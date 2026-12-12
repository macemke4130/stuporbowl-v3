# CLAUDE.md

Website for **Stupor Bowl**, an annual alleycat bike race in Minneapolis (stuporbowl.org). The repo has two parts: an Astro static frontend and a small Express + MySQL API with JWT-based admin auth. It is deployed on Heroku.

See also [AGENTS.md](AGENTS.md) for Astro dev-server conventions and doc links.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs `astro dev --host` (port 4321) and the Express API under nodemon (`server.js`, port 3001) together via `concurrently` |
| `npm run build` | `astro build` → `dist/` (Heroku runs this through `heroku-postbuild`) |
| `npm start` | `node server.js`, the production entry point |
| `npm run preview` | Astro preview of the build |

There are no tests, linter or formatter scripts. Node >= 22.12.0. Astro 7.

## Architecture

### Frontend (`src/`), Astro, static output
- [src/layouts/Layout.astro](src/layouts/Layout.astro): the single site layout. It holds **all global CSS** (`<style is:global>`): design tokens in `:root` (`--site-*`, `--standard-spacing`, and so on), the custom `sb` font (`src/assets/fonts/*.woff`), and cascade layers `reset, defaults, layout, components, utilities, overrides`. Put new global styles in the matching `@layer`. The site is dark themed, uses logical properties (`inline-size`, `margin-block`) and is mobile first, with the main breakpoint at 992px.
- [src/pages/index.astro](src/pages/index.astro): the current homepage, a temporary landing page for Stupor Bowl 28 (Feb 13 2027) with calls for sponsors and volunteers. Images are imported from `src/assets/images/` and rendered with `astro/components/Image.astro`.
- [src/pages/login.astro](src/pages/login.astro) and [src/pages/admin/](src/pages/admin/): the admin area (dashboard, new post, list or edit posts). Every page is client-side only and uses `<script is:inline>` to call the API.
- [src/components/privateRoute.astro](src/components/privateRoute.astro): wraps admin page content. It stays hidden until the client validates the JWT in `localStorage` through `POST /api/admin/validate-jwt`, and otherwise redirects to `/login`. It sets `data-user-logged-in` on `<html>`, which toggles `.logged-in-only` / `.logged-out-only`.
- [src/components/SiteNavigation.astro](src/components/SiteNavigation.astro): nav links. It is **currently not rendered** because the nav was removed for the temporary homepage. Most of the routes it links to (`/about`, `/faq`, …) don't exist yet.
- [src/utils.ts](src/utils.ts): the `api(uri, method, body)` fetch helper.

Styling convention: component-scoped `<style>` blocks with native CSS nesting, with no Tailwind or CSS framework.

### Backend (repo root), Express 5 (ESM)
- [server.js](server.js): app setup, CORS allowlist (localhost:4321, the Heroku app and www.stuporbowl.org), and the public routes `GET /api/health`, `/api/racers/2026` (table `year2026`), `/api/posts` and `/api/post/:id`. In production (`NODE_ENV=production`) it also serves `dist/` with a catch-all to `dist/index.html`.
- [auth.js](auth.js): an Express router mounted at the top level. It handles `/api/admin/login-attempt`, `new-user`, `new-post`, `edit-post` and `validate-jwt`. JWTs are signed with `JWT_SECRET` and expire after 365 days.
- [dbConnect.js](dbConnect.js): the mysql2 pool and a `query(sql, values)` promise wrapper that logs every formatted SQL statement. `prepData(obj)` builds `columns` / `?` marks / `values` for INSERTs, and `apiRoute = "/api"`.
- [config/index.js](config/index.js): reads `.env` with dotenv.
- [db.sql](db.sql): a scratch file of schema and queries (`users`, `posts`). It is not a migration system.
- [curls.md](curls.md): example curl calls for the API.

### Environment variables (`.env`, gitignored)
`JAWSDB_URL` (used as the MySQL **host**), `DB_USER`, `DB_PASS`, `DB_SCHEMA`, `JWT_SECRET`, `PORT` and `NODE_ENV`.

### Permissions model
`users.permissions` is a 16-character bit string. Each index maps to `permissionList` in `auth.js`: `is-admin, new-post, edit-post, delete-post, new-user, edit-user, delete-user, read-racer, edit-racer`. Index 0 (`is-admin`) grants everything. The bit string is embedded in the JWT and also cached in `localStorage` on login, along with `id`, `token`, `displayName` and `email`.

## Known issues / gotchas

Check for these before you build on the admin area:

- **`api()` is not defined in the browser.** Inline scripts (`login.astro`, `admin/*`, `privateRoute.astro`) call a global `api(...)`, but `src/utils.ts` is never imported or exposed, and `is:inline` scripts can't import modules. The admin flow doesn't work until this is wired up.
- **Port mismatch.** `src/utils.ts` and `curls.md` point at `http://localhost:3004`, but the server defaults to port 3001, and so does the Vite `/api` proxy in [astro.config.mjs](astro.config.mjs). Prefer relative `/api/...` URLs so that both the dev proxy and same-origin production work.
- **The `Layout.astro` inline script** attaches a listener to `#logout-button`, which no longer exists now that the nav is removed. This throws a null error on every page.
- **Auth weaknesses in `auth.js`:** `validateRequest` doesn't `await` the async `validateJWT`, so the `=== false` check never trips and an invalid signature is not rejected. The login query interpolates `email` straight into SQL, which allows injection; use `?` placeholders as the other queries do.
- `showMessage`, `showLoginFailure` and `showPostFailure` are called but never defined. `/admin/new-user` and `/admin/edit-user` are linked from the dashboard but have no pages, and delete-post has no API route.
- `edit-posts.astro` builds HTML from post data with `innerHTML`, which is an XSS risk.
