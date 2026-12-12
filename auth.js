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

const permissionList = ["is-admin", "new-post", "edit-post", "delete-post", "new-user", "edit-user", "delete-user", "read-racer", "edit-racer"];

// Returns the verified payload, or null if the token is missing, expired, or has a bad signature.
const verifyToken = (tokenFromClient) => {
  if (typeof tokenFromClient !== "string" || tokenFromClient === "") return null;

  try {
    return jwt.verify(tokenFromClient, privateKey, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
};

const validateRequest = (authorizationHeader, actions) => {
  if (typeof authorizationHeader !== "string" || !authorizationHeader.startsWith("Bearer ")) {
    return false;
  }

  const payload = verifyToken(authorizationHeader.slice("Bearer ".length));

  if (!payload || typeof payload.permissions !== "string") {
    return false;
  }

  const userPermissions = payload.permissions.split("").map((str) => Number(str));

  const isAdmin = !!userPermissions[0];
  if (isAdmin) return true;

  return actions.every((action) => {
    const actionIndex = permissionList.indexOf(action);

    if (actionIndex === -1) {
      throw new Error("Action not found in [permissionList]");
      return false;
    }

    return userPermissions[actionIndex] === 1;
  });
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
      const jwtPayload = {
        email: userFromServer.email,
        permissions: userFromServer.permissions,
      };

      const token = jwt.sign(jwtPayload, privateKey, { expiresIn: "365d" });

      res.json({
        message: "Login Success",
        status: 200,
        data: {
          token,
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
    res.json(unauthorizedResponse);
  }
});

router.post(`${apiRoute}/admin/new-user`, async (req, res) => {
  const valid = validateRequest(req.headers.authorization, ["new-user"]);

  if (!valid) {
    res.json(unauthorizedResponse);
    return;
  }

  try {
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
  const valid = validateRequest(req.headers.authorization, ["edit-post"]);

  if (!valid) {
    res.json(unauthorizedResponse);
    return;
  }

  try {
    const { postId, title, content } = req.body ?? {};

    if (typeof title !== "string" || typeof content !== "string") {
      res.json(invalidPostResponse);
      return;
    }

    // The title is stored as plain text; the content is stored as sanitized HTML.
    const sql = await query(`UPDATE posts SET title = ?, content = ? WHERE id = ?`, [title, sanitizePostContent(content), postId]);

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
  const valid = validateRequest(req.headers.authorization, ["new-post"]);

  if (!valid) {
    res.json(unauthorizedResponse);
    return;
  }

  try {
    // Column names are fixed here, never taken from the request body.
    const { title, content, posted_by } = req.body ?? {};

    if (typeof title !== "string" || typeof content !== "string") {
      res.json(invalidPostResponse);
      return;
    }

    // The title is stored as plain text; the content is stored as sanitized HTML.
    const sql = await query(`INSERT INTO posts (title, content, posted_by) VALUES (?, ?, ?)`, [title, sanitizePostContent(content), posted_by]);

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

router.post(`${apiRoute}/admin/validate-jwt`, async (req, res) => {
  const tokenFromClient = req.body.token;
  res.json(verifyToken(tokenFromClient) !== null);
});

(async () => {})();

export default router;
