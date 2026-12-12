# CLAUDE.md

Website for **Stupor Bowl**, an annual alleycat bike race in Minneapolis (stuporbowl.org). The repo has two parts:

- a static Astro site: the homepage with news, a race archive, articles, racer registration, and a small admin area
- an Express 5 API: MySQL for posts, users and registrations, JWT admin auth, a read-only SQLite database of photo EXIF data, and an RSS feed

It deploys to Heroku as **one Express process**. That process serves both `dist/` and `/api` on the same port.

See also [AGENTS.md](AGENTS.md) for Astro dev-server conventions and doc links.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs `astro dev --host` (port 4321) and the Express API under nodemon (`server.js`, on `PORT` from `.env`) together via `concurrently` |
| `npm run build` | `astro build` → `dist/`, then `generate-rss-manifest.js` → `dist/static-posts.json`, then `generate-exif-db.sh` → `dist/images.db`. Heroku runs this through `heroku-postbuild` |
| `npm start` | `node server.js`, the production entry point. Set `NODE_ENV=production` so it also serves `dist/` |
| `npm run preview` | Astro preview of the build. It has no API, so use `npm start` to test the API with the build |

There are no tests, linter or formatter scripts. Node >= 22.12.0. Astro 7.

## How the browser reaches the API

- The browser **always calls relative `/api/...` URLs**. Never hardcode a host or port.
- **Production:** Express serves the built site and `/api` on the same origin.
- **Development:** the Vite proxy in [astro.config.mjs](astro.config.mjs) forwards `/api` from port 4321 to Express on `PORT`, which it reads from `.env`. It also strips the `Origin` header, so pages opened from a LAN IP (a phone, for example) get past the CORS check without being added to the CORS list.
- The CORS list in [server.js](server.js) only matters for cross-origin callers.

## Architecture

### Frontend (`src/`), Astro, static output

- [src/layouts/Layout.astro](src/layouts/Layout.astro): the site layout.
  - **Page width:** by default `<main>` is limited to `--article-inline-size` (60ch) and centred, the same as the `Article` component. That rule sits in the `layout` cascade layer.
  - To make one element full width, give it the `.full-width` class.
    - It works at any depth, and the rule is in the `utilities` layer, so it beats a component's own `max-inline-size`.
    - `Hero`, `TextHero`, `Article`, `Submission` and `Organizers` pass a `class` prop to their root element, so `<TextHero class="full-width">` works.
    - New components should do the same with `class:list={["their-class", Astro.props.class]}`.
    - `<html>` has `overflow-x: clip`, so `100vw` elements don't cause sideways scrolling where scrollbars take up space.
  - `<Layout contentWidth="...">` picks the page width from a `:root` token:

    | `contentWidth` | Token | Used by |
    | --- | --- | --- |
    | `"article"` (default) | `--article-inline-size` (60ch) | articles, homepage, admin, most pages |
    | `"feature"` | `--feature-page-inline-size` (80ch) | `registration/stupor-bowl-28.astro`, `archive/index.astro` |
    | `"archive"` | `--archive-page-inline-size` (60ch) | every race page, through `ArchiveRaceLayout` |

    Change a token to resize every page of that kind. Layout sets `--page-inline-size` on `<main>` from it.
  - Two components break out of the page width on their own:
    - `Hero` always adds `full-width` to its root, so heroes span the viewport on every page.
    - `ArchiveNavigation` wraps its `<nav>` in a `.full-width` band. The `<nav>` inside keeps `--site-max-inline-size`, so Previous and Next line up with the header.
    - `TextHero` does not; it stays at the page width unless given `class="full-width"`.
  - `<Layout contentWidth="full">` still lifts the limit for a whole page, but no page uses it now.
  - `<head>` contains inline scripts that define the **page-wide globals** `api(path, method = "GET", body)`, `validateToken()` and `checkPermissions()`.
    - `api()` sends `Authorization: Bearer <localStorage.token>` on every request and returns the parsed JSON.
    - On load, the layout checks the token. If it's valid, it sets `data-user-logged-in`, `data-is-admin` or `data-is-organizer` on `<html>`, which toggles `.logged-in-only` / `.logged-out-only`.
  - It renders the header, with mobile and desktop copies of `SiteNavigation`, and the footer.
    - Each copy gets a `variant` prop so their IDs don't collide.
    - On desktop the archive menu is a flyout. It closes on Escape, on a click elsewhere in the page, or when focus moves elsewhere in the page. Switching to another window or the developer tools leaves it open.
    - On mobile, inside the hamburger menu, it expands in place like an accordion.
    - The nav CSS, including the archive menu's, lives in `Layout.astro`.
    - `header` has `position: relative; z-index: 100`, so its menus cover the page. Keep page and component `z-index` values below 100.
  - Scripts at the end of the file wire up the hamburger menu and the `.logout-button`s.
  - It holds **all global CSS** in `<style is:global>`:
    - design tokens in `:root` (`--site-*`, `--article-inline-size`, and so on)
    - the custom `sb` font (`src/assets/fonts/*.woff`)
    - cascade layers `reset, defaults, layout, components, utilities, overrides`. Put new global styles in the matching `@layer`.
  - The site is dark themed, uses logical properties (`inline-size`, `margin-block`) and is mobile first, with the main breakpoint at 992px.
- **Pages** ([src/pages/](src/pages/)):
  - `index.astro`: the Stupor Bowl 28 hero (Feb 13 2027) plus "Latest News" from `GET /api/posts`.
  - `archive/`: one `stupor-bowl-N/index.astro` per race. Images and videos sit next to each page. `stupor-bowl-3` is the template:
    - Race pages use [ArchiveRaceLayout](src/layouts/ArchiveRaceLayout.astro), not `Layout`, and pass their hero with `slot="hero"`. The layout:
      - reads the race number from the URL
      - renders the hero, then `<ArchiveNavigation>`, then the page content, then `<ArchiveNavigation>` again
    - [ArchiveNavigation](src/components/ArchiveNavigation.astro) shows "Previous Race", the current race plus 6 around it, and "Next Race".
      - The window shifts near the first and last race, so there are always 7 numbers.
      - At the ends, Previous or Next is a link with no address and `aria-disabled="true"`, dimmed and skipped by Tab.
      - On phones it stacks onto three lines.
    - [src/data/racePages.ts](src/data/racePages.ts) is the build-time list of race pages, found by scanning the `stupor-bowl-N/` folders. Both `ArchiveNavigation` and the site nav's archive menu use it.
    - Each page starts with a hero: `<TextHero slot="hero">`, or `<Hero slot="hero">` when there's a background image.
    - The hero holds `<h1>Stupor Bowl N</h1>` and `<time id="date-published" datetime="YYYY-MM-DD">Month Dth, YYYY</time>`. These are written statically in each page, using the dates from `races.ts`.
    - The `id` is what gives the page its date in the RSS feed. Keep it on new race pages.
    - Pages with missing content end with `<Submission>`, placed after the hero.
    - Every race's number, date and optional title live in [src/data/races.ts](src/data/races.ts). The overview page (`archive/index.astro`) lists all of them, and keeps its card images in a map keyed by race number.
    - The nav's **Archive** button opens a menu that `SiteNavigation.astro` builds from `racePages.ts`: a "See all" link, then one link per `archive/stupor-bowl-N/` folder, newest first.
      - Each link is `<span class="race-number">Stupor Bowl N</span> <span class="race-year">YYYY</span>`. The year sits on its own line at 80% size.
      - The space between the spans is an explicit `{" "}`, because Astro's HTML compression removes the newline. Without it, screen readers would read "Stupor Bowl 272026".
      - The desktop flyout uses three columns.
    - Adding a race folder adds it to the menu. If a folder has no matching entry in `races.ts`, the build fails.
  - `articles/`: code of conduct, FAQ and mission statement.
  - `registration/stupor-bowl-28.astro`: the racer sign-up form, which posts to `/api/registrations/2027`.
  - `login.astro` and `admin/`: dashboard, new post, list posts and edit post. New post and edit post use `RichTextEditor` for the content.
  - `404.astro`.
- **Components** ([src/components/](src/components/)):
  - `Hero`, `TextHero`, `Article`, `PublishedOn`, `Organizers`, `Submission` (the "this archive is incomplete" call to action) and `Dialog` (a `<dialog>` wrapper).
  - [FormMessage](src/components/FormMessage.astro): a form's success or failure message, a `role="status"` paragraph that stays in the page while empty so screen readers announce it when filled. Scripts set `dataset.state` to `"success"` or `"error"` and fill it with `replaceChildren(text, optionalLink)`. Used by login, new post and edit post.
  - [RichTextEditor](src/components/RichTextEditor.astro): a Tiptap editor wrapped in a `<rich-text-editor>` custom element. Use it like a textarea: `<RichTextEditor id="post-content" label="Content" />`, then read and write HTML through the element's `.value`, which is `""` when empty.
    - The toolbar offers bold, italic, link, H2, H3, quote, bulleted and numbered lists, undo and redo. It follows the ARIA toolbar pattern: one Tab stop, then arrow keys, Home and End.
    - Links are added through `window.prompt` and must be `https:`, `http:`, `mailto:` or a `/` path. Pasted content is reduced to the same formatting.
    - **What it can produce must stay inside the allowlist in `postContent.js`.** To add a format, enable it in the component's `StarterKit.configure()` and add its tag to the allowlist, plus styles in the editor and in `.post-content` on `index.astro`.
  - `privateRoute.astro` wraps admin pages. It redirects to `/login` when `validateToken()` fails, and it relies on the layout's globals.
- **RSS:** `generate-rss-manifest.js` scans `dist/articles` and `dist/archive` after the build. A page is skipped if it has no `<h1>`, and it gets a date only if it has `<time id="date-published" datetime="...">`; see `articles/faq.astro`. Pages without that tag still appear in the feed, dated 1970.
- **Client code convention:** page scripts are `<script is:inline>`, unbundled. There are two exceptions, both using a bundled `<script>`: a component that renders more than once on a page, like `SiteNavigation` (Astro includes the script only once), and a component that imports an npm package, like `RichTextEditor`. Inline scripts run in one shared global scope, so don't redeclare the layout's top-level names (`api`, `validateToken`, `checkPermissions`, `logoutButtons`, `hamburgerButton`, …) in page scripts.
- **Styling:** component-scoped `<style>` blocks with native CSS nesting. No Tailwind or CSS framework.
  - Wrap the rules in each page or component `<style>` block in `@layer components { … }`, as in `registration/stupor-bowl-28.astro`.
  - `Layout.astro` sets the layer order in a `<style is:inline>` at the top of `<head>`, before any bundled CSS. Astro outputs CSS in import order, so without that tag, a page that imports a component before `Layout` would make `components` the lowest-priority layer. Keep the tag first in `<head>`. With it in place, `components` rules beat `reset` and `defaults` and lose to `utilities` and `overrides`.
  - Rules outside any layer beat every layered rule, so don't leave new rules unlayered. One unlayered global rule already exists: `button.link` in `Layout.astro`.
  - **Only ever use logical CSS properties:**

    | Use | Not |
    | --- | --- |
    | `inline-size` / `block-size` and their `min-`/`max-` forms | `width` / `height` |
    | `margin-inline` / `margin-block`, `padding-inline-start`, and so on | `margin-left`, `padding-top`, and so on |
    | `inset-inline-start`, `inset-block-end` | `left`, `bottom` |
    | `border-block-end` | `border-bottom` |
    | `text-align: start` / `end` | `left` / `right` |

    Two exceptions, because CSS has no logical version of them:
    - Media queries use `@media (min-width: …)`. `inline-size` is only a container-query feature and never matches inside `@media`.
    - The offsets in `box-shadow` are physical.

### Backend (repo root), Express 5 (ESM)

- [server.js](server.js): app setup, the CORS list and these routes:
  - `GET /api/health`
  - `GET /api/posts` and `GET /api/post/:id`. Both run `content` through `sanitizePostContent()` before sending it.
  - `POST /api/registrations/2027`: public. It only accepts the columns in `registrationFields`, with string or boolean values, and returns 400 for anything else. In a transaction, it increments `racer_counters` and inserts into `registrations`. To add a form field, add the column to `registrationFields` too.
  - `POST /api/images/photo-data`: takes `{ filenames: [] }` and returns EXIF and GPS rows from `images.db` (SQLite through better-sqlite3, read-only). No page calls it yet.
  - `GET /rss.xml`: merges MySQL posts with `dist/static-posts.json`.
  - Any unmatched `/api` path returns a JSON 404. This handler must stay after every API route.
  - In production, it also serves `express.static("dist")`. Anything else gets `dist/404.html` with status 404; this handler must stay last. There is no single-page-app fallback, because every page is its own HTML file.
- [auth.js](auth.js): an Express router mounted at the top level.
  - Routes: `/api/admin/login-attempt`, `new-user`, `new-post`, `edit-post` and `validate-jwt`.
  - `new-post` and `edit-post` require `title` and `content` to be strings (otherwise `status: 400` in the body), store the title as given and store the content through `sanitizePostContent()`.
  - `verifyToken()` returns the verified JWT payload or `null`. It accepts HS256 only.
  - `validateRequest(authorizationHeader, actions)` checks the permission bits in that verified payload.
  - JWTs are signed with `JWT_SECRET` and expire after 365 days.
- [postContent.js](postContent.js): `sanitizePostContent(content)`, the one place that decides what HTML a post body may contain.
  - It uses `sanitize-html` with an allowlist: `p, br, h2, h3, strong, em, ul, ol, li, blockquote, a`. Links keep only `href` (`http`, `https` or `mailto`) and always get `rel="noopener noreferrer"`. `b` and `i` become `strong` and `em`.
  - Content with no formatting tags is treated as plain text: it is escaped, blank lines become `<p>`s and single line breaks become `<br>`s. Old posts go through this path.
  - It runs on save and again on read. `RichTextEditor` must not offer formatting outside this allowlist, or it will be stripped.
- [dbConnect.js](dbConnect.js): the mysql2 pool.
  - `query(sql, values)` is a promise wrapper. It logs every formatted statement.
  - `transaction(cb)` runs the queries in `cb` on one connection and rolls back if any of them fail.
  - `prepData(obj)` builds `columns`, `?` marks and `values` from an object's keys. **Only pass it server-built objects**, because the keys become SQL column names unescaped.
  - It also exports `apiRoute = "/api"`.
- [config/index.js](config/index.js): reads `.env` with dotenv.
- [generate-exif-db.sh](generate-exif-db.sh) builds `dist/images.db` from `dist/images`. It needs `exiftool` and `sqlite3`, which Heroku installs from [Aptfile](Aptfile), and it skips the step if either is missing.
- [db.sql](db.sql) is a scratch file of schema and queries. It is not a migration system. [curls.md](curls.md) has example curl calls, and [archive-sources.md](archive-sources.md) lists sources for archive content.

**API response convention:** most routes return `{ message, status, data }` with HTTP 200, even for errors. Clients check `data === null` or `status` in the body, not the HTTP status. Exceptions: `registrations` and `photo-data` use real 4xx/5xx statuses, and `validate-jwt` returns a bare boolean.

### Environment variables (`.env`, gitignored)

`JAWSDB_URL` (used as the MySQL **host**), `DB_USER`, `DB_PASS`, `DB_SCHEMA`, `JWT_SECRET`, `PORT` (3004 locally; Heroku sets its own) and `NODE_ENV`.

### Permissions model

- `users.permissions` is a 16-character bit string.
- Each index maps to `permissionList` in `auth.js`: `is-admin, new-post, edit-post, delete-post, new-user, edit-user, delete-user, read-racer, edit-racer`.
- Index 0 (`is-admin`) grants everything.
- The bit string is embedded in the JWT. On login it is also cached in `localStorage`, along with `id`, `token`, `displayName` and `email`. The server only trusts the copy in the JWT.

## Known issues / gotchas

- **Rendering posts:** titles, author names and dates are plain text; set them with `textContent`. Only `post.content`, which the API has sanitized, may go in with `innerHTML` (as in `index.astro`). Never put any other API field in `innerHTML`.
- **The client sets the author:** `new-post` takes `posted_by` from the request body, which comes from `localStorage.id`. The JWT payload doesn't include the user's id yet; add it there and read it on the server.
- **Missing pages and routes:**
  - The dashboard links to `/admin/new-user` and `/admin/edit-user`, which have no pages.
  - Delete-post has neither a handler nor an API route.
  - The nav links to `/about`, `/coverage` and `/contact`, which have no pages.
  - RSS items for database posts point to `/news/:id`, which has no page.
- **`PublishedOn.astro` doesn't work with RSS:** it puts `id="date-published"` on its `<div>` instead of the `<time>`, and the `<time>` has no text. No page uses it yet.
- **Logged secrets:** `query()` logs every SQL statement, including password hashes from `new-user`.
