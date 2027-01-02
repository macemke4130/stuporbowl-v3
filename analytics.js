// Site analytics: page views and interaction events, stored one row per event in the analytics table.
// Visitors are counted by a random id the browser keeps in localStorage (see trackEvent in Layout.astro). No cookies.
//
// POST /api/analytics is public and always answers 204, whether the event was stored or skipped, so it never
// tells a caller anything. The other routes are for /admin/analytics and need a login.
import express from "express";

import { query } from "./dbConnect.js";
import { authorizeRequest, hasValidSession } from "./auth.js";

const router = express.Router();

const unauthorizedResponse = { message: "Unauthorized", status: 401, data: null };
const serverErrorResponse = { message: "Server error", status: 500, data: null };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const eventNamePattern = /^[a-z0-9-]{1,64}$/;

// Crawlers, link previews, uptime monitors and scripts. Most bots don't run JavaScript at all, so this is a backstop.
const botPattern =
  /bot|crawl|spider|slurp|archiver|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|monitor|pingdom|curl|wget|python|httpclient|okhttp|axios|node-fetch|go-http/i;

// Days are counted in Central Standard Time (UTC-6), the race's time zone. Fixed offset: in summer a day
// starts an hour off, which doesn't matter for a February race. UNIX_TIMESTAMP keeps this independent of
// the MySQL server's own time zone.
const centralDay = `DATE(TIMESTAMP('1970-01-01') + INTERVAL (UNIX_TIMESTAMP(date_created) - 21600) SECOND)`;

const allowedRanges = [7, 30, 90, 365, 0]; // days; 0 is all time

// Every environment records into its own database: production into JawsDB, npm run dev into the local MySQL from
// .env. So local testing never touches production's numbers, and the local analytics page shows local visits.
const shouldSkip = (req) => {
  // Do Not Track and Global Privacy Control.
  if (req.get("dnt") === "1" || req.get("sec-gpc") === "1") return true;

  const userAgent = req.get("user-agent") ?? "";
  if (userAgent === "" || botPattern.test(userAgent)) return true;

  // Logged-in admins and organizers. The page already skips them; this catches anything that slips through.
  if (hasValidSession(req)) return true;

  return false;
};

const deviceType = (req) => {
  if (req.get("sec-ch-ua-mobile") === "?1") return "mobile";
  return /Mobi|Android|iPhone|iPod/i.test(req.get("user-agent") ?? "") ? "mobile" : "desktop";
};

const withoutWww = (hostname) => hostname.toLowerCase().replace(/^www\./, "");

// Only the referring site's domain is kept, never the full address. Links within this site aren't referrals.
const referrerDomain = (referrer, req) => {
  if (typeof referrer !== "string" || referrer === "") return null;

  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (withoutWww(url.hostname) === withoutWww(req.hostname)) return null;
    return url.hostname.toLowerCase().slice(0, 255);
  } catch {
    return null;
  }
};

const optionalText = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, 255) : null);

// Beacons are sent as text/plain, which needs no CORS preflight, so the JSON is parsed here.
router.post("/api/analytics", express.text({ type: "*/*", limit: "4kb" }), async (req, res) => {
  res.status(204).end();

  if (shouldSkip(req)) return;

  // express.json() has already parsed it if it came as application/json.
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return;
    }
  }

  const { visitorId, sessionId, event, detail, path, referrer } = body ?? {};

  if (typeof visitorId !== "string" || !uuidPattern.test(visitorId)) return;
  if (typeof sessionId !== "string" || !uuidPattern.test(sessionId)) return;
  if (typeof event !== "string" || !eventNamePattern.test(event)) return;
  if (typeof path !== "string" || !path.startsWith("/")) return;

  // Query strings and hashes are dropped: they can hold ids, and they'd split one page into many.
  const cleanPath = path.split(/[?#]/)[0].slice(0, 255);
  const raceMatch = cleanPath.match(/^\/archive\/stupor-bowl-(\d+)(\/|$)/);

  try {
    await query(
      `INSERT INTO analytics (visitor_id, session_id, event_name, event_detail, path, race_number, referrer_domain, device_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        visitorId.toLowerCase(),
        sessionId.toLowerCase(),
        event,
        optionalText(detail),
        cleanPath,
        raceMatch ? Number(raceMatch[1]) : null,
        referrerDomain(referrer, req),
        deviceType(req),
      ],
      { log: false },
    );
  } catch (error) {
    console.error("Couldn't store an analytics event:", error.message);
  }
});

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const maxCustomDays = 3660; // about ten years

// Start of a YYYY-MM-DD Central day (UTC-6, like centralDay) in Unix seconds, or null if it isn't a real date.
const centralDayStart = (value) => {
  if (typeof value !== "string" || !datePattern.test(value)) return null;
  const midnightUtc = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(midnightUtc) || new Date(midnightUtc).toISOString().slice(0, 10) !== value) return null;
  return midnightUtc / 1000 + 21600;
};

// The range asked for: ?from=YYYY-MM-DD&to=YYYY-MM-DD (Central days, both included), or else ?days= (one of
// allowedRanges, default 30). Returns { error } for a bad custom range rather than quietly showing another one.
const rangeFrom = (req) => {
  const { from, to } = req.query;
  if (from !== undefined || to !== undefined) {
    const start = centralDayStart(from);
    const toStart = centralDayStart(to);
    if (start === null || toStart === null) return { error: "Dates must be real dates written as YYYY-MM-DD." };
    if (toStart < start) return { error: "The start date must be on or before the end date." };
    if ((toStart - start) / 86400 + 1 > maxCustomDays) return { error: "A custom range can be at most ten years long." };
    return { from, to, start, end: toStart + 86400 };
  }

  const days = Number(req.query.days ?? 30);
  return { days: allowedRanges.includes(days) ? days : 30 };
};

// The WHERE clause for a range, with its values. 0 days means all time. Custom ranges compare Unix seconds, so
// they line up with centralDay whatever the MySQL server's time zone.
const rangeFilter = (range) => {
  if (range.start !== undefined) {
    return { where: "date_created >= FROM_UNIXTIME(?) AND date_created < FROM_UNIXTIME(?)", values: [range.start, range.end] };
  }
  return range.days > 0 ? { where: "date_created >= NOW() - INTERVAL ? DAY", values: [range.days] } : { where: "1 = 1", values: [] };
};

const badRangeResponse = (error) => ({ message: error, status: 400, data: null });

// Everything /admin/analytics shows except the journeys.
router.get("/api/analytics/summary", async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["read-analytics"]);
    if (!user) return res.json(unauthorizedResponse);

    const range = rangeFrom(req);
    if (range.error) return res.json(badRangeResponse(range.error));
    const { where, values } = rangeFilter(range);
    const opts = { log: false };

    // One query at a time: hosted MySQL plans (JawsDB) allow only a few connections per user, and firing these
    // all at once alongside the journeys request ran out of them. Each query takes milliseconds.
    const [totals] = await query(
      `SELECT
         SUM(event_name = 'pageview') AS pageViews,
         COUNT(DISTINCT visitor_id) AS visitors,
         COUNT(DISTINCT session_id) AS visits,
         SUM(event_name <> 'pageview') AS events
       FROM analytics WHERE ${where}`,
      values,
      opts,
    );
    const daily = await query(
      `SELECT DATE_FORMAT(${centralDay}, '%Y-%m-%d') AS day,
         SUM(event_name = 'pageview') AS pageViews,
         COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics WHERE ${where} GROUP BY day ORDER BY day`,
      values,
      opts,
    );
    const pages = await query(
      `SELECT path, COUNT(*) AS pageViews, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics WHERE ${where} AND event_name = 'pageview'
       GROUP BY path ORDER BY pageViews DESC, path LIMIT 25`,
      values,
      opts,
    );
    const referrers = await query(
      `SELECT referrer_domain AS domain, COUNT(*) AS pageViews, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics WHERE ${where} AND referrer_domain IS NOT NULL
       GROUP BY referrer_domain ORDER BY visitors DESC, domain LIMIT 25`,
      values,
      opts,
    );
    const devices = await query(
      `SELECT device_type AS device, COUNT(DISTINCT visitor_id) AS visitors, SUM(event_name = 'pageview') AS pageViews
       FROM analytics WHERE ${where} GROUP BY device_type ORDER BY visitors DESC`,
      values,
      opts,
    );
    const events = await query(
      `SELECT event_name AS event, race_number AS raceNumber, COUNT(*) AS count, COUNT(DISTINCT visitor_id) AS visitors
       FROM analytics WHERE ${where} AND event_name <> 'pageview'
       GROUP BY event_name, race_number ORDER BY count DESC, event, raceNumber LIMIT 50`,
      values,
      opts,
    );
    const [oldest] = await query(`SELECT MIN(date_created) AS oldest, COUNT(*) AS rows_stored FROM analytics`, [], opts);

    // SUM and COUNT come back as strings or numbers depending on the column; send numbers.
    const numbers = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value]));

    res.json({
      message: "Analytics summary",
      status: 200,
      data: {
        days: range.days ?? null,
        from: range.from ?? null,
        to: range.to ?? null,
        totals: numbers({ pageViews: totals.pageViews ?? 0, visitors: totals.visitors, visits: totals.visits, events: totals.events ?? 0 }),
        daily: daily.map(numbers),
        pages: pages.map(numbers),
        referrers: referrers.map(numbers),
        devices: devices.map(numbers),
        events: events.map(numbers),
        oldest: oldest.oldest,
        rowsStored: Number(oldest.rows_stored),
      },
    });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

// The most recent visits, each with its events in order: how people moved through the site.
// ?visitor=<id> shows every visit by one visitor instead.
router.get("/api/analytics/journeys", async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["read-analytics"]);
    if (!user) return res.json(unauthorizedResponse);

    const opts = { log: false };
    const visitor = typeof req.query.visitor === "string" && uuidPattern.test(req.query.visitor) ? req.query.visitor.toLowerCase() : null;
    const range = visitor ? null : rangeFrom(req);
    if (range?.error) return res.json(badRangeResponse(range.error));
    const { where, values } = visitor ? { where: "visitor_id = ?", values: [visitor] } : rangeFilter(range);

    const sessions = await query(
      `SELECT session_id AS sessionId, visitor_id AS visitorId, MIN(date_created) AS started
       FROM analytics WHERE ${where}
       GROUP BY session_id, visitor_id ORDER BY started DESC LIMIT 25`,
      values,
      opts,
    );

    if (sessions.length === 0) {
      return res.json({ message: "No visits", status: 200, data: { visitor, sessions: [] } });
    }

    const sessionIds = sessions.map((session) => session.sessionId);
    const visitorIds = [...new Set(sessions.map((session) => session.visitorId))];

    // One query at a time, like the summary: hosted MySQL allows only a few connections.
    const events = await query(
      `SELECT session_id AS sessionId, date_created AS time, event_name AS event, event_detail AS detail, path, referrer_domain AS referrer, device_type AS device
       FROM analytics WHERE session_id IN (?) ORDER BY id`,
      [sessionIds],
      opts,
    );
    const visitCounts = await query(
      `SELECT visitor_id AS visitorId, COUNT(DISTINCT session_id) AS visits FROM analytics WHERE visitor_id IN (?) GROUP BY visitor_id`,
      [visitorIds],
      opts,
    );

    const visitsByVisitor = new Map(visitCounts.map((row) => [row.visitorId, Number(row.visits)]));

    res.json({
      message: "Recent visits",
      status: 200,
      data: {
        visitor,
        sessions: sessions.map((session) => {
          const sessionEvents = events.filter((event) => event.sessionId === session.sessionId);
          return {
            sessionId: session.sessionId,
            visitorId: session.visitorId,
            started: session.started,
            visitorVisits: visitsByVisitor.get(session.visitorId) ?? 1,
            device: sessionEvents[0]?.device ?? null,
            referrer: sessionEvents.find((event) => event.referrer)?.referrer ?? null,
            events: sessionEvents.map(({ time, event, detail, path }) => ({ time, event, detail, path })),
          };
        }),
      },
    });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

// Deletes the oldest six months of data: every row from the oldest one up to six months after it.
// Admins only (is-admin), since it can't be undone.
router.post("/api/analytics/remove-oldest", async (req, res) => {
  try {
    const user = await authorizeRequest(req, ["is-admin"]);
    if (!user) return res.json(unauthorizedResponse);

    const [{ oldest, until }] = await query(`SELECT MIN(date_created) AS oldest, MIN(date_created) + INTERVAL 6 MONTH AS until FROM analytics`);

    if (!oldest) {
      return res.json({ message: "There's no data to remove.", status: 200, data: { affectedRows: 0, from: null, until: null } });
    }

    const sql = await query(`DELETE FROM analytics WHERE date_created < ?`, [until]);

    res.json({ message: "Removed the oldest six months.", status: 200, data: { affectedRows: sql.affectedRows, from: oldest, until } });
  } catch (error) {
    console.error(error);
    res.json(serverErrorResponse);
  }
});

export default router;
