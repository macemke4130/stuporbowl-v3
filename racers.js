// Admin API for registered racers. Every route needs a login (the sb_session cookie):
// reading needs the read-racer permission, editing needs edit-racer.
// Responses follow the usual { message, status, data } shape with HTTP 200.
import express from "express";

import { query } from "./dbConnect.js";
import { authorizeRequest } from "./auth.js";
import { racerFields, racerOptions } from "./src/data/racerFields.js";

const router = express.Router();

const unauthorizedResponse = { message: "Unauthorized", status: 401, data: null };
const serverErrorResponse = { message: "Server error", status: 500, data: null };

// Columns sent to the admin pages. DATE_FORMAT keeps birthday a plain YYYY-MM-DD string:
// a JavaScript Date would be shifted by the server's time zone when turned into JSON.
const racerColumns = `id, date_created, race_year, racer_number, name, email, pronouns,
  DATE_FORMAT(birthday, '%Y-%m-%d') AS birthday, twin_cities_local, origin_city, bike_type, race_type,
  gender_category, shirt_size, payment_method, racer_has_paid, racer_has_signed_waiver`;

const booleanColumns = Object.keys(racerFields).filter((column) => racerFields[column].type === "boolean");

// MySQL BOOL columns come back as 0 or 1 (or NULL); send real booleans.
const toRacer = (row) => {
  const racer = { ...row };

  for (const column of booleanColumns) {
    racer[column] = Boolean(racer[column]);
  }

  return racer;
};

const positiveInteger = (value) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

const isRealDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

// Checks one submitted value against racerFields. Returns { value } to store, or { error } to send back.
const validateField = (column, rawValue) => {
  const field = racerFields[column];

  if (field.type === "boolean") {
    return typeof rawValue === "boolean" ? { value: rawValue } : { error: `${field.label} must be true or false.` };
  }

  if (typeof rawValue !== "string") {
    return { error: `${field.label} must be text.` };
  }

  const value = rawValue.trim();

  if (value === "") {
    return field.required ? { error: `${field.label} can't be empty.` } : { value: null };
  }

  if (field.maxLength && value.length > field.maxLength) {
    return { error: `${field.label} can be at most ${field.maxLength} characters.` };
  }

  if (field.type === "email" && !/^[^\s@]+@[^\s@]+$/.test(value)) {
    return { error: `${field.label} must be an email address.` };
  }

  if (field.type === "date" && !isRealDate(value)) {
    return { error: `${field.label} must be a date (YYYY-MM-DD).` };
  }

  if (field.type === "enum" && !racerOptions[column].some(([option]) => option === value)) {
    return { error: `${field.label} must be one of: ${racerOptions[column].map(([option]) => option).join(", ")}.` };
  }

  return { value };
};

// The years that have registrations, newest first. Declared before /:race_year so "years" isn't read as a year.
router.get("/api/racers/years", async (req, res) => {
  try {
    if (!(await authorizeRequest(req, ["read-racer"]))) {
      res.json(unauthorizedResponse);
      return;
    }

    const sql = await query(`SELECT DISTINCT race_year FROM registrations ORDER BY race_year DESC`);

    res.json({ message: "Registration years", status: 200, data: sql.map((row) => row.race_year) });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

// Every racer registered for one year, by racer number.
router.get("/api/racers/:race_year", async (req, res) => {
  try {
    if (!(await authorizeRequest(req, ["read-racer"]))) {
      res.json(unauthorizedResponse);
      return;
    }

    const raceYear = positiveInteger(req.params.race_year);

    if (!raceYear) {
      res.json({ message: "race_year must be a year.", status: 400, data: null });
      return;
    }

    const sql = await query(`SELECT ${racerColumns} FROM registrations WHERE race_year = ? ORDER BY racer_number`, [raceYear]);

    res.json({ message: `Racers for ${raceYear}`, status: 200, data: sql.map(toRacer) });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

// One racer, by registrations.id. data is null (status 404) if there's no such racer.
router.get("/api/racer/:id", async (req, res) => {
  try {
    if (!(await authorizeRequest(req, ["read-racer"]))) {
      res.json(unauthorizedResponse);
      return;
    }

    const id = positiveInteger(req.params.id);

    if (!id) {
      res.json({ message: "id must be a racer's id.", status: 400, data: null });
      return;
    }

    const sql = await query(`SELECT ${racerColumns} FROM registrations WHERE id = ? LIMIT 1`, [id]);

    if (!sql[0]) {
      res.json({ message: "No such racer.", status: 404, data: null });
      return;
    }

    res.json({ message: "Racer", status: 200, data: toRacer(sql[0]) });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

// Updates any of the columns in racerFields; send only the ones that change. Other keys are ignored.
// Returns the updated racer. Invalid values get status 400 and nothing is saved.
router.post("/api/racer/:id", async (req, res) => {
  try {
    if (!(await authorizeRequest(req, ["edit-racer"]))) {
      res.json(unauthorizedResponse);
      return;
    }

    const id = positiveInteger(req.params.id);

    if (!id) {
      res.json({ message: "id must be a racer's id.", status: 400, data: null });
      return;
    }

    const body = req.body ?? {};
    const changes = {};

    for (const column of Object.keys(racerFields)) {
      if (!Object.hasOwn(body, column)) continue;

      const result = validateField(column, body[column]);

      if (result.error) {
        res.json({ message: result.error, status: 400, data: null });
        return;
      }

      changes[column] = result.value;
    }

    const columns = Object.keys(changes);

    if (columns.length === 0) {
      res.json({ message: "Nothing to update.", status: 400, data: null });
      return;
    }

    // Column names come from racerFields, never from the request, so they're safe in the SQL.
    const assignments = columns.map((column) => `${column} = ?`).join(", ");
    const sql = await query(`UPDATE registrations SET ${assignments} WHERE id = ?`, [...columns.map((column) => changes[column]), id]);

    if (sql.affectedRows === 0) {
      res.json({ message: "No such racer.", status: 404, data: null });
      return;
    }

    const updated = await query(`SELECT ${racerColumns} FROM registrations WHERE id = ? LIMIT 1`, [id]);

    res.json({ message: "Racer updated.", status: 200, data: toRacer(updated[0]) });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

export default router;
