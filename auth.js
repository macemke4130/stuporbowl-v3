import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";

import { query, apiRoute, prepData } from "./dbConnect.js";
import { sanitizePostContent } from "./postContent.js";

import config from "./config/index.js";
const privateKey = config.keys.jwt;

const saltRounds = 10;

const unauthorizedResponse = {
  message: "Unauthorized",
  status: 401,
  data: null,
};

const invalidPostResponse = {
  message: "Title and content must be text.",
  status: 400,
  data: null,
};

const permissionList = ["is-admin", "new-post", "edit-post", "delete-post", "new-user", "edit-user", "delete-user", "read-racer", "edit-racer", "read-analytics"];

// Returns the verified payload, or null if the token is missing, expired, or has a bad signature.
const verifyToken = (tokenFromClient) => {
  if (typeof tokenFromClient !== "string" || tokenFromClient === "") return null;

  try {
    return jwt.verify(tokenFromClient, privateKey, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
};

// How long a login lasts. login.astro tells people this, so keep the two in step.
const tokenLifetime = "14d";
const tokenLifetimeMs = 14 * 24 * 60 * 60 * 1000;

// The login token lives in this cookie. Page scripts can't read it (httpOnly), the browser only sends it
// to /api, and SameSite=Strict keeps other sites from making the browser send it (CSRF).
const sessionCookieName = "sb_session";
const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "strict",
  // Secure in production (HTTPS). Off locally so http://localhost and LAN addresses work in development.
  secure: process.env.NODE_ENV === "production",
  path: "/api",
};

const readSessionToken = (req) => {
  const cookieHeader = req.headers.cookie;

  if (typeof cookieHeader !== "string") {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");

    if (name === sessionCookieName) {
      return decodeURIComponent(rest.join("="));
    }
  }

  return null;
};

// Returns the current user ({ id, email, full_name, permissions }) for a valid token, or null.
// The token only proves who someone is. Their permissions come from the users table on every request,
// so removing a user or changing their permissions takes effect immediately, not when the token expires.
// Database errors are thrown, so a route can tell "not allowed" apart from "server problem".
const getUserFromToken = async (tokenFromClient) => {
  const payload = verifyToken(tokenFromClient);

  // Tokens from before ids were added (or from anywhere else) have no numeric id and are refused.
  if (!payload || !Number.isInteger(payload.id)) {
    return null;
  }

  const sql = await query(`SELECT id, email, full_name, permissions FROM users WHERE id = ? LIMIT 1`, [payload.id]);

  return sql[0] ?? null;
};

const hasPermissions = (permissions, actions) => {
  if (typeof permissions !== "string") {
    return false;
  }

  const userPermissions = permissions.split("").map((str) => Number(str));

  const isAdmin = !!userPermissions[0];
  if (isAdmin) return true;

  return actions.every((action) => {
    const actionIndex = permissionList.indexOf(action);

    if (actionIndex === -1) {
      throw new Error("Action not found in [permissionList]");
    }

    return userPermissions[actionIndex] === 1;
  });
};

// Returns the current user if the request's session cookie is valid and the user has every permission in actions, otherwise null.
const authorizeRequest = async (req, actions) => {
  const user = await getUserFromToken(readSessionToken(req));

  if (!user || !hasPermissions(user.permissions, actions)) {
    return null;
  }

  return user;
};

const router = express.Router();

router.post(`${apiRoute}/admin/login-attempt`, async (req, res) => {
  try {
    const { email: emailFromClient, password: passwordFromClient } = req.body ?? {};

    // Only accept strings: mysql2 expands objects passed to `?` into `key` = value pairs.
    if (typeof emailFromClient !== "string" || typeof passwordFromClient !== "string") {
      res.json(unauthorizedResponse);
      return;
    }

    const sql = await query(`SELECT id, email, password, permissions, full_name FROM users WHERE email = ? LIMIT 1`, [emailFromClient]);

    const userFromServer = sql[0];

    if (!userFromServer) {
      res.json(unauthorizedResponse);
      return;
    }

    const passwordMatch = await bcrypt.compare(passwordFromClient, userFromServer.password);

    if (passwordMatch) {
      // Only the id: permissions are looked up on every request (see getUserFromToken).
      const token = jwt.sign({ id: userFromServer.id }, privateKey, { algorithm: "HS256", expiresIn: tokenLifetime });

      res.cookie(sessionCookieName, token, { ...sessionCookieOptions, maxAge: tokenLifetimeMs });

      // The token itself is only in the cookie, never in the response body.
      res.json({
        message: "Login Success",
        status: 200,
        data: {
          id: userFromServer.id,
          displayName: userFromServer.full_name,
          email: userFromServer.email,
          permissions: userFromServer.permissions,
        },
      });
    } else {
      res.json(unauthorizedResponse);
    }
  } catch (error) {
    // A server problem, not a wrong password, so the login page can say so.
    console.error(error);
    res.json({ message: "Server error", status: 500, data: null });
  }
});

router.post(`${apiRoute}/admin/logout`, (req, res) => {
  res.clearCookie(sessionCookieName, sessionCookieOptions);
  res.json({ message: "Logged out", status: 200, data: null });
});

router.post(`${apiRoute}/admin/new-user`, async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["new-user"]);

    if (!user) {
      res.json(unauthorizedResponse);
      return;
    }

    const { email, password, fullName, permissions } = req.body;

    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const data = prepData({ email, password: hashedPassword, full_name: fullName, permissions });

    console.log(data);

    const sql = await query(`INSERT INTO users (${data.columns}) VALUES (${data.marks})`, data.values);

    const response = {
      message: "Successfully created new user.",
      status: 200,
      data: sql,
    };

    res.json(response);
  } catch (error) {
    const response = {
      message: error.sqlMessage,
      status: error.errno,
      data: null,
    };

    res.json(response);
  }
});

router.post(`${apiRoute}/admin/edit-post`, async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["edit-post"]);

    if (!user) {
      res.json(unauthorizedResponse);
      return;
    }

    const { postId, title, content } = req.body ?? {};

    if (typeof title !== "string" || typeof content !== "string") {
      res.json(invalidPostResponse);
      return;
    }

    // The title is stored as plain text; the content is stored as sanitized HTML.
    // Deleted posts can't be edited; affectedRows is 0 for them, the same as for a post that doesn't exist.
    const sql = await query(`UPDATE posts SET title = ?, content = ? WHERE id = ? AND COALESCE(deleted, 0) = 0`, [title, sanitizePostContent(content), postId]);

    res.json(sql);
  } catch (error) {
    const response = {
      message: error.sqlMessage,
      status: error.errno,
      data: null,
    };

    res.json(response);
  }
});

router.post(`${apiRoute}/admin/new-post`, async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["new-post"]);

    if (!user) {
      res.json(unauthorizedResponse);
      return;
    }

    // Column names are fixed here, never taken from the request body.
    // The author is whoever the token belongs to; any posted_by in the body is ignored.
    const { title, content } = req.body ?? {};

    if (typeof title !== "string" || typeof content !== "string") {
      res.json(invalidPostResponse);
      return;
    }

    // The title is stored as plain text; the content is stored as sanitized HTML.
    const sql = await query(`INSERT INTO posts (title, content, posted_by) VALUES (?, ?, ?)`, [title, sanitizePostContent(content), user.id]);

    res.json(sql);
  } catch (error) {
    const response = {
      message: error.sqlMessage,
      status: error.errno,
      data: null,
    };

    res.json(response);
  }
});

// Soft delete: sets posts.deleted, never removes the row. Deleted posts disappear from every API route and the RSS feed.
// affectedRows is 1 when the post was deleted, 0 when it doesn't exist or was already deleted.
router.post(`${apiRoute}/admin/delete-post`, async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["delete-post"]);

    if (!user) {
      res.json(unauthorizedResponse);
      return;
    }

    const postId = Number(req.body?.postId);

    if (!Number.isInteger(postId) || postId < 1) {
      res.json({ message: "postId must be a post's id.", status: 400, data: null });
      return;
    }

    const sql = await query(`UPDATE posts SET deleted = 1 WHERE id = ? AND COALESCE(deleted, 0) = 0`, [postId]);

    res.json({ message: sql.affectedRows ? "Post deleted." : "No such post.", status: 200, data: { affectedRows: sql.affectedRows } });
  } catch (error) {
    console.error(error);
    res.json({ message: "Server error", status: 500, data: null });
  }
});

// The logged-in user, from the session cookie. Pages use this to check the login and to show or hide admin links.
// data is null with status 401 when there's no valid login. A database error gives status 500 instead,
// so pages can tell "logged out" apart from "couldn't check" and don't log anyone out over an outage.
router.get(`${apiRoute}/admin/me`, async (req, res) => {
  try {
    const user = await getUserFromToken(readSessionToken(req));

    if (!user) {
      res.json(unauthorizedResponse);
      return;
    }

    res.json({
      message: "Logged in",
      status: 200,
      data: { id: user.id, displayName: user.full_name, email: user.email, permissions: user.permissions },
    });
  } catch (error) {
    console.error(error);
    res.json({ message: "Couldn't check the login", status: 500, data: null });
  }
});

(async () => {})();

// True when the request carries a valid login token. Checks only the signature and expiry, never the database,
// so analytics can cheaply skip logged-in admins on every page view.
const hasValidSession = (req) => verifyToken(readSessionToken(req)) !== null;

// racers.js and analytics.js use these for their own routes.
export { authorizeRequest, hasValidSession };

export default router;
