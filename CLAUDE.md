# CLAUDE.md

Website for **The Stupor Bowl Archive** (stuporbowl.org), an archive of Stupor Bowl, the annual alleycat bike race in Minneapolis. It's run by volunteer developers, not the race organizers: "we" in site copy means the developers. In copy write "The Stupor Bowl Archive" or "the Archive" with initial caps; only the header wordmark uses lowercase "the" and "archive". The repo has two parts:

- a static Astro site: the homepage with news, a race archive, articles, and a small admin area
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
  - `<head>` contains inline scripts that define the **page-wide globals** `api(path, method = "GET", body)`, `getCurrentUser()` and `checkPermissions()`.
    - `api()` returns the parsed JSON, or `undefined` if the request itself failed. It sends no auth header: the login is the `httpOnly` `sb_session` cookie, which the browser sends to `/api` by itself. Nothing about the login is kept in `localStorage`.
    - `getCurrentUser()` calls `GET /api/admin/me` once per page and shares the answer: `data` is `{ id, displayName, email, permissions }` when logged in, `status: 401` when not, `status: 500` when the server couldn't check.
    - **Analytics:** a third inline script defines `window.trackEvent(name, detail?)` and records a `pageview` on every page, plus `email-link` (the address) and `outbound-link` (the host) clicks anywhere. A link with `data-track="name"` records that event instead (detail: the link's host), as the homepage's Stupor Bowl 28 links do (`sb-28-link`, `sb-28-button`). `name` is lowercase letters, digits and dashes. Visitors are a random UUID in `localStorage` (`stuporbowl-visitor-id`); a visit (`stuporbowl-visit`) ends after 30 minutes without activity. Nothing is sent with Do Not Track or Global Privacy Control on, after opting out on `/privacy-policy` (`localStorage` `stuporbowl-analytics-opt-out` = `"true"`, checked before every send), or while logged in: events wait for `getCurrentUser()`. It sends with `navigator.sendBeacon` as `text/plain` to `POST /api/analytics`. Components call it for interactions: `Gallery` (`gallery-photo` with "photo N" once the photo has stayed a second, `gallery-thumbnails`) and `WeatherConditions` (`weather-units`). The server adds the race number from the path.
    - On load, the layout calls it. If there's a user, it sets `data-user-logged-in`, `data-is-admin` or `data-is-organizer` on `<html>`, which toggles `.logged-in-only` / `.logged-out-only`.
  - **Page titles:** `<Layout title="…">` sets the tab title to "<title> | The Stupor Bowl Archive"; without it, just "The Stupor Bowl Archive" (the homepage and admin pages). `ArchiveRaceLayout` passes "Stupor Bowl N". Give new pages a `title`.
  - **Link previews (OpenGraph):** every page gets `description`, a canonical URL, `og:*` tags and `twitter:card` `summary_large_image`. URLs are absolute, built from `site: "https://stuporbowl.org"` in [astro.config.mjs](astro.config.mjs). Layout props:
    - `description` (defaults to one for the whole Archive); give new pages one or two sentences.
    - `shareTitle` (defaults to `title`, or the site name), `shareType` (`"website"` or `"article"`).
    - `shareImage` (an imported image) and `shareImageAlt`. It's cropped to 1.91:1 with sharp's "attention" crop, at most 1200 × 630 and never enlarged, as a JPEG without EXIF.
    - Without `shareImage`, pages use [src/assets/og/default.png](src/assets/og/default.png): the wordmark beside the spoke-cards photo. It's a screenshot of [scripts/og-image/default.html](scripts/og-image/default.html); the command to regenerate it is in that file.
    - `ArchiveRaceLayout` sets the title "Stupor Bowl N · YYYY" (with the race's `title` if it has one), a description built from what the page has (photo count, podiums, full results; no weather), and the race's image from [src/data/raceImages.ts](src/data/raceImages.ts) when it's landscape or square and at least 900px wide (races 10, 20 and 27 now), with alt text from `raceImageAlts`. Other races use the default image.
    - The 404 page has no canonical URL or `og:url`.
  - It renders the header, with mobile and desktop copies of `SiteNavigation`, and the footer.
    - The header wordmark reads "the Stupor Bowl archive": `.wordmark-the` small above the start of "Stupor Bowl" (raised from the baseline with `vertical-align`, not placed from the top of the box: the `sb` font's line metrics differ between Apple and Android, and box-based offsets put "the" on the "S" on Android), `.tld` ("archive") where ".org" used to be.
    - The footer has a Privacy Policy link (0.875rem) and "1998 until forever". No Contact link (Contact is in the main navigation) and no copyright line.
    - Each copy gets a `variant` prop so their IDs don't collide.
    - On desktop the archive menu is a flyout. It closes on Escape, on a click elsewhere in the page, or when focus moves elsewhere in the page. Switching to another window or the developer tools leaves it open.
    - On mobile, inside the hamburger menu, it expands in place like an accordion.
    - There is no login link: organizers type `/login` themselves. `Dashboard` and `Logout` (`.logged-in-only`) only appear once logged in. Public pages shouldn't mention the admin area.
    - The nav CSS, including the archive menu's, lives in `Layout.astro`.
    - `header` has `position: relative; z-index: 100`, so its menus cover the page. Keep page and component `z-index` values below 100.
  - Scripts at the end of the file wire up the hamburger menu and the `.logout-button`s.
  - It holds **all global CSS** in `<style is:global>`:
    - `main { min-inline-size: 0 }`: `<main>` is a grid item of `<body>`, so without it wide content such as a table would widen the whole page instead of scrolling in its own box.
    - `.post-card`, the news card used by `LatestNews`, the homepage's Upcoming Race notice and the admin post list. Pages add only their own extras.
    - design tokens in `:root` (`--site-*`, `--article-inline-size`, and so on)
    - the custom `sb` font (`src/assets/fonts/*.woff`)
    - cascade layers `reset, defaults, layout, components, utilities, overrides`. Put new global styles in the matching `@layer`.
  - The site is dark themed, uses logical properties (`inline-size`, `margin-block`) and is mobile first, with the main breakpoint at 992px.
- **Pages** ([src/pages/](src/pages/)):
  - `index.astro`: a `TextHero` reading "The Stupor Bowl Archive", where only "Stupor Bowl" is the `<h1>`; "The" and "Archive" are `<span>`s beside it in a `.site-heading` div that copies the global h1 look, and an "Upcoming Race" notice card (`#sb-28-info`: `.post-card` in an amber warning colorway, at most 30rem wide) that sends people to the organizers' Instagram, then `<ArchiveList order="newest" />`. The Archive doesn't host upcoming-race information. No news for now: `LatestNews` can go back in.
  - `archive/`: one `stupor-bowl-N/index.astro` per race. Images and videos sit next to each page. `stupor-bowl-3` is the template:
    - Race pages use [ArchiveRaceLayout](src/layouts/ArchiveRaceLayout.astro), not `Layout`, and pass their hero with `slot="hero"`. The layout:
      - reads the race number from the URL
      - renders the hero, then `<ArchiveNavigation>`, then the race-day weather (if any), then the photo gallery (always), then the podiums (if any), then the full results (the `results` slot), then the organizers and sponsors (if any), then the page content, then `<ArchiveNavigation>` again
    - **Photo gallery:** each race page shows the photos in `stupor-bowl-N/gallery/<photographer>/`, from every photographer together, in the order they were taken.
      - Every race page has the gallery. A race with no photos gets only the "Submitted Photos" heading, the subheading "No photos from this race yet" and the "Were you there?" slide asking for photos: no arrows, position line, thumbnails or script.
      - Folder names are `firstname-lastname` or just `firstname`. Each folder may hold a `config.json` with `{ "photographerName": "…", "adjustMinutes": 0, "captions": { "2026-mace-35.webp": "Podium" } }`. `adjustMinutes` corrects a camera clock that was set wrong. `captions` (optional) maps a file name in that folder to a caption shown above the credit; a caption for a file that isn't there fails the build. Without `config.json`, the build warns and makes the name from the folder name, so `lucas-mace` becomes "Lucas Mace". A value of the wrong type fails the build.
      - Only camera and phone photos belong there. A file with no EXIF `DateTimeOriginal`, such as a scan or a flyer, is skipped with a warning. Photos are resized and renamed beforehand with the user's own batch tool; the site does no preprocessing.
      - [src/data/gallery.ts](src/data/gallery.ts) reads the photos with `import.meta.glob` and their EXIF with `sharp` + `exifr` (exifr can't read WebP by itself). It uses `OffsetTimeOriginal`, or `-06:00` when that's missing, and keeps latitude and longitude for a future map. Ties are broken by photographer, then by file name.
      - [Gallery](src/components/Gallery.astro) is a carousel: a subheading ("Photos taken in chronological order on race day"), one large photo with its optional caption and its credit ("Photo by Name · time", the only credit), round chevron buttons over the photo's left and right edges (`aria-label` "Previous photo" / "Next photo"; hidden on phones, where swiping replaces them), a "Photo N of M" line under it, then a scrolling row of thumbnails with an icon button (a grid of squares: "Show all thumbnails"; a row of squares: "Show thumbnails in a row", set as its `aria-label` and `title`, plus `aria-expanded`) that wraps them onto lines. The button only appears when the row overflows (a `ResizeObserver` rechecks on resize), and stays while expanded so it can be collapsed. Thumbnails are 6rem, and 40% smaller (3.6rem) on phones.
        - After the last photo, a final slide (with a dashed "+" thumbnail) asks people to email their photos to `submissionEmail` from [src/data/contact.ts](src/data/contact.ts), with the subject "Photos from Stupor Bowl N". `Submission` uses the same constant. The position reads "Send yours" there.
        - The large photos are a horizontal CSS scroll-snap track, so swiping, trackpads and arrow keys scroll natively. All images lazy load (the gallery is below the fold), with a `srcset` up to 1600px wide.
        - It doesn't loop. At either end, the chevrons and the arrow keys play a short bounce animation (skipped with `prefers-reduced-motion`). Swiping past the end relies on the browser's own overscroll bounce; `overscroll-behavior-x: contain` stops that swipe from scrolling the page or going back.
        - Without JavaScript, the track still swipes and the thumbnails are links to `#gallery-photo-N`; the controls and "Show all" button stay hidden.
        - Don't nest pseudo-elements like `&::-webkit-scrollbar` in its styles: Chrome then drops the whole stylesheet (the same problem `Dialog` had with `&::backdrop`).
      - **Privacy:** the resized images Astro serves have no EXIF, but Astro also copies each imported original, GPS included, into `dist/_astro/` under a hashed name that nothing links to.
    - [ArchiveNavigation](src/components/ArchiveNavigation.astro) shows "Previous Race", every race number, and "Next Race".
      - The numbers sit in a row 7 numbers wide (`--races-visible`) that scrolls sideways. A bundled script centres the current race in the row on load, scrolling only the row; without JavaScript it starts at race 1.
      - At the ends, Previous or Next is a link with no address and `aria-disabled="true"`, dimmed and skipped by Tab.
      - On phones it stacks onto three lines.
    - [src/data/racePages.ts](src/data/racePages.ts) is the build-time list of race pages, found by scanning the `stupor-bowl-N/` folders. Both `ArchiveNavigation` and the site nav's archive menu use it.
    - Each page starts with a hero: `<TextHero slot="hero">`, or `<Hero slot="hero">` when there's a background image.
    - The hero holds `<h1>Stupor Bowl N</h1>` and `<time id="date-published" datetime="YYYY-MM-DD">Month Dth, YYYY</time>`. These are written statically in each page, using the dates from `races.ts`.
    - The `id` is what gives the page its date in the RSS feed. Keep it on new race pages.
    - Pages with missing content end with `<Submission>`, placed after the hero.
    - Every race's number, date and optional title live in [src/data/races.ts](src/data/races.ts). [ArchiveList](src/components/ArchiveList.astro) shows all of them as image cards (`order="oldest"`, the default, or `"newest"`) and takes the card images from `raceImages` in [src/data/raceImages.ts](src/data/raceImages.ts), keyed by race number: a chosen card image, or else the race page's `<Hero>` image (races 20, 23 and 27 now). Race pages use the same map for their link preview image. Races without one show a plain grey gradient. Add new card images there by hand: a glob over image files would copy every matched original into `dist/`. The build warns when a race page has a `<Hero background>` but no card image. The overview page (`archive/index.astro`) uses it oldest first; the homepage newest first.
    - **Podiums:** a race folder can hold `_podiums.ts` (the underscore stops Astro treating it as an endpoint) exporting `podiums: Podium[]`. [src/data/podiums.ts](src/data/podiums.ts) has the type, a commented example and the checks; [Podiums](src/components/Podiums.astro) renders one table per podium. `ArchiveRaceLayout` puts it after the gallery and before the page content, so it lands before `<Submission>`.
      - Each podium has `places` (`{ place, name, note? }`) and either `raceType` (`"Stupor"` / `"Speed"`, with an optional `category`: `"Women"`, `"Trans and Gender Non-Conforming"`, `"Open"`) or a `title` for special podiums ("First Out of Towner", "Dead Fucking Last"). Without a title it's "<raceType> Race: <category>".
      - Tables show Stupor podiums, then Speed, then the rest, each in the order written. Columns: Place ("1st"), Name (as the racer prefers; no links; `name: "redacted"`, any case, shows a solid white bar 12 characters wide, read as "Name redacted" by screen readers) and Note, which only appears when a place in that table has one. Ties are two places with the same number, usually with the note "Tie". Disqualifications are noted in Note.
      - A place can also have a `footnote`: a longer plain-text explanation. Its Note cell gets a superscript number (after the note) linking to `#podium-note-N` in a "Notes" list (small `h3`) under the last table. Numbers run 1, 2, 3 across the whole page in display order. Each footnote has a ↩ link back to `#podium-note-ref-N`, visually hidden until it has keyboard focus. A script makes both jumps scroll (and move focus) without adding the `#hash` to the address; without JavaScript they are plain anchors. No highlight.
      - Bad data (unknown race type or category, missing title, place that isn't a whole number 0 or more, empty name) fails the build. In `npm run dev`, a newly added `_podiums.ts` (or gallery `config.json`) may not show up until the dev server restarts.
    - **Full results:** [AllResults](src/components/AllResults.astro) wraps a plain HTML table written in the race's `index.astro`: `<AllResults slot="results"><table>…</table></AllResults>`. `slot="results"` makes `ArchiveRaceLayout` put it right after the podiums, wherever it's written in the page. It has an "All Results" heading (`title` prop to change it), styles the table like the podium tables through `:global()`, and scrolls inside its own focusable box (at most `60vh` tall, and sideways when wider than the page) with the top row sticky (the `<thead>` row, or the first row of a table without one) and subtle zebra striping on even body rows. A table pasted into `.astro` can't contain `{` or `}` as text.
    - **Organizers and sponsors:** a race folder can hold `_organizers.ts` (`organizers: Organizer[]`, each `{ name, title?, image? }`, with the headshot imported from the race's `images/` folder) and `_sponsors.ts` (`sponsors: string[]`). [src/data/organizers.ts](src/data/organizers.ts) and [src/data/sponsors.ts](src/data/sponsors.ts) load and check them. [Organizers](src/components/Organizers.astro) shows small cards like the weather tiles (round headshot if there is one, name, title); [Sponsors](src/components/Sponsors.astro) shows a centred list of name pills. `ArchiveRaceLayout` renders both after the full results, organizers first. Race 23 is the example.
    - **Race-day weather:** a race in `races.ts` can have `weather`, the day's row from the National Weather Service F6 climate summary (Twin Cities MN), pasted as is, e.g. `"7 25 12 19 1 46 0 0.00 0.0 1 11.1 21 130 M M 6 28 140"`.
      - [WeatherConditions](src/components/WeatherConditions.astro) parses it in its frontmatter (the comments there list every column) and shows a grid of tiles: high, low and average temperature, precipitation, new snowfall, snow depth, average and maximum wind (with the peak gust), wind direction as a compass name, sky (an NWS name such as "Mostly Cloudy" plus % cloud cover) and, only when recorded, % of possible sunshine. `M` shows as "Not recorded", `T` as "Trace".
      - Older races only have the 8-column daily summary (`Date High Low Mean HDD CDD Precip. Snow`, e.g. race 1's `"24 27 14 21 44 0 T T"`). The format is recognised by column count; tiles for measurements it lacks (snow depth, wind, sky, sunshine) are left out rather than shown as "Not recorded".
      - The build fails if the row doesn't have 8, 18 or 19 columns, a value isn't a number, `M` or `T`, or its day of the month doesn't match the race date.
      - An Imperial / Metric switch swaps each value from its `data-imperial` / `data-metric` attributes. The choice is kept in `localStorage` (`stuporbowl-weather-units`). Without JavaScript the switch is hidden and values stay imperial.
    - The nav's **Archive** button opens a menu that `SiteNavigation.astro` builds from `racePages.ts`: a "See all" link, then one link per `archive/stupor-bowl-N/` folder, newest first.
      - Each link is `<span class="race-number">Stupor Bowl N</span> <span class="race-year">YYYY</span>`. The year sits on its own line at 80% size.
      - The space between the spans is an explicit `{" "}`, because Astro's HTML compression removes the newline. Without it, screen readers would read "Stupor Bowl 272026".
      - The desktop flyout uses three columns.
    - Adding a race folder adds it to the menu. If a folder has no matching entry in `races.ts`, the build fails.
  - `articles/`: code of conduct, FAQ and mission statement.
  - `registration/stupor-bowl-28.astro`: the racer sign-up form. **Not in use:** nothing on the site links to it (no nav item, no mentions on other pages, nothing in the privacy policy), but the page and its API stay. If registration comes back, re-add the nav link and a privacy policy section on what the form stores. It posts to `/api/registrations/<year>`, with the year written into the form's `data-race-year` at build time.
  - **The current race year** is `currentRaceYear` in [src/data/currentRace.js](src/data/currentRace.js), plain JavaScript because `server.js` imports it too. The registration route, the registration form and the racers page all read it. Change it once a year.
  - `admin/analytics.astro`: totals for a time range (7, 30, 90 days, 1 year, all time, or a custom From / To range of Central days; picking a preset fills the date fields with its dates, and showing a custom range unselects the presets), a bar chart of unique visitors per day (SVG drawn by the page script at the box's real width, with a hover tooltip and a "Show as a table" view), top pages, referring sites, mobile and desktop, interactions by race (count, visitors, and those visitors as a % of the range's unique visitors, to one decimal place), and the 25 most recent visits with each step in order (a returning visitor links to all of their visits). Times are Central. **Download CSV** saves what's on screen (the range, every section and the visits shown) as one CSV built in the browser, one block per section; cells starting with `= + - @` get a leading `'` so spreadsheets don't run them as formulas. Admins also get **Remove 6 months of oldest data**, confirmed in a `Dialog`.
  - `login.astro` and `admin/`: dashboard, new post, list posts (`edit-posts.astro`: cards with Edit and Delete; Delete asks for confirmation in a `Dialog`) and edit post. New post and edit post use `RichTextEditor` for the content.
    - `admin/racers.astro`: the registered racers for `currentRaceYear`, or `?year=YYYY`.
      - The page has a `TextHero` ("2027 Racers"), links to every year with registrations ("No Previous Years" when there are none), and a summary: count, paid, waivers, race types and shirt sizes.
      - It has a search box and a table: racer number, name, email, pronouns, bike, race and category.
      - Year links update the address with `history.pushState` and reload the table.
      - Sorting (click a header; click again to reverse) and searching happen in the browser and never call the API.
      - Clicking a row opens that racer. The name is also a real link, for keyboard users.
      - On small screens the table scrolls inside its own box, with the number and name columns pinned.
    - `admin/racer.astro?id=<registrations.id>`: everything about one racer.
      - A **Mark as paid / Mark as not paid** button saves `racer_has_paid` straight away.
      - The form for the other registration fields is generated from `racerFields`, and saves only the fields that changed.
      - Without `edit-racer`, the page is read-only.
    - [src/data/racerFields.js](src/data/racerFields.js) (plain JavaScript, shared with `racers.js`) lists the editable `registrations` columns with their rules, plus `racerOptions` and `racerLabels` for the ENUM columns (`"single-speed"` → "Single Speed"). The pages get the labels as JSON in a `<script type="application/json" id="racer-labels">`. Keep the options in step with the table's ENUMs.
  - `privacy-policy.astro`: the privacy policy, linked from the footer. Its opt-out box, at the bottom of the page (the analytics section has "opt out below" buttons that scroll to it and focus its heading, with no `#hash`), turns analytics off or back on for the browser; turning it off first records an `analytics-opt-out` event (waiting at most a second for `trackEvent`, which returns a promise), then deletes the visitor and visit IDs. Turning it back on records `analytics-opt-in`, under a new visitor ID. **Keep the policy in step with what the site collects**: if you add a tracked event, a stored field or a `localStorage` key, update the page.
  - `404.astro`.
- **Components** ([src/components/](src/components/)):
  - `Hero`, `TextHero`, `Article`, `PublishedOn`, `Submission` (the "this archive is incomplete" call to action) and `Dialog` (a `<dialog>` wrapper that passes every attribute, such as `id`, `aria-labelledby` and `closedby`, through to the `<dialog>`; `closeButton` adds a × close button that works without script).
  - [FiftyFifty](src/components/FiftyFifty.astro): an image and slotted text, half and half, on a card tile at page width. `image` is an imported image (aspect ratio kept), `alt` defaults to `""`, `flip` puts the image on the left (it's on the right by default), `labelledby` (the slotted heading's id) makes it a `<section aria-labelledby>` region instead of a `<div>`, `loading` defaults to `"lazy"`. Phones stack it with the image on top. The text (usually `h2`, `p` and an `<a class="button">` you add yourself) is vertically centred and always start-aligned. No page uses it now.
  - [LatestNews](src/components/LatestNews.astro): news posts from `GET /api/posts` as `.post-card` cards under an `h2` (post titles are `h3`). Props: `title` (default "Latest News"), `limit` (newest N; all when left out), `id` (default `latest-news`; give each copy on a page its own, since the heading's id comes from it) and `class`. A bundled script fetches the posts once for every copy on the page and shows "Couldn't load the news…" or "No news yet." when needed. Its styles are global (`<style is:global>`, scoped by `.latest-news`) because the cards are built in the browser. No page uses it right now.
  - [FormMessage](src/components/FormMessage.astro): a form's success or failure message, a `role="status"` paragraph that stays in the page while empty so screen readers announce it when filled. Scripts set `dataset.state` to `"success"` or `"error"` and fill it with `replaceChildren(text, optionalLink)`. Used by login, new post and edit post.
  - [RichTextEditor](src/components/RichTextEditor.astro): a Tiptap editor wrapped in a `<rich-text-editor>` custom element. Use it like a textarea: `<RichTextEditor id="post-content" label="Content" />`, then read and write HTML through the element's `.value`, which is `""` when empty.
    - The toolbar offers bold, italic, link, H2, H3, quote, bulleted and numbered lists, undo and redo. It follows the ARIA toolbar pattern: one Tab stop, then arrow keys, Home and End.
    - Links are added through `window.prompt` and must be `https:`, `http:`, `mailto:` or a `/` path. Pasted content is reduced to the same formatting.
    - **What it can produce must stay inside the allowlist in `postContent.js`.** To add a format, enable it in the component's `StarterKit.configure()` and add its tag to the allowlist, plus styles in the editor and in `.post-content` on `index.astro`.
  - `privateRoute.astro` wraps admin pages. It redirects to `/login` only when `getCurrentUser()` answers `status: 401`; during a server outage it stays on the page. It relies on the layout's globals.
- **RSS:** `generate-rss-manifest.js` scans `dist/articles` and `dist/archive` after the build. A page is skipped if it has no `<h1>`, and it gets a date only if it has `<time id="date-published" datetime="...">`; see `articles/faq.astro`. Pages without that tag still appear in the feed, dated 1970.
- **Client code convention:** page scripts are `<script is:inline>`, unbundled. There are two exceptions, both using a bundled `<script>`: a component that renders more than once on a page, like `SiteNavigation` (Astro includes the script only once), and a component that imports an npm package, like `RichTextEditor`. Inline scripts run in one shared global scope, so don't redeclare the layout's top-level names (`api`, `getCurrentUser`, `currentUserRequest`, `checkPermissions`, `trackEvent`, `logoutButtons`, `logUserOut`, `hamburgerButton`, …) in page scripts.
- **Styling:** component-scoped `<style>` blocks with native CSS nesting. No Tailwind or CSS framework.
  - Wrap the rules in each page or component `<style>` block in `@layer components { … }`, as in `registration/stupor-bowl-28.astro`.
  - Don't use `<style is:inline>` in pages or components. Astro leaves an inline style where it's written, which for a page is after `</html>`, so the browser can draw the content unstyled first (the homepage card flashed). Use `<style>`, or `<style is:global>` when a page script builds the markup (the admin pages), since scoped styles don't reach elements made in the browser. Both go into `<head>`. The layer-order tag in `Layout.astro` is the one inline style.
  - `Layout.astro` sets the layer order in a `<style is:inline>` at the top of `<head>`, before any bundled CSS. Astro outputs CSS in import order, so without that tag, a page that imports a component before `Layout` would make `components` the lowest-priority layer. Keep the tag first in `<head>`. With it in place, `components` rules beat `reset` and `defaults` and lose to `utilities` and `overrides`.
  - Rules outside any layer beat every layered rule, so don't leave new rules unlayered. One unlayered global rule already exists: `button.link` in `Layout.astro`.
  - **Focus styles:** every element gets the site's focus ring (`*:focus-visible`: 5px dotted accent). When a label wraps an input that is visually hidden, such as a segmented switch or a styled toggle, give the label `class="focus-label"` (in the `utilities` layer) so the label shows that ring instead. Make the hidden input cover exactly its label (`position: absolute; inset: 0`), and don't clip the group with `overflow`, or the ring gets cut off. `WeatherConditions`' Imperial / Metric switch is the example.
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
  - **Posts are soft-deleted.** `posts.deleted` (`tinyint(1)`, nullable, default 0) marks a deleted post; rows are never removed. Every query that reads posts (both routes above, `/rss.xml`) or edits them (`edit-post`) must filter with `COALESCE(posts.deleted, 0) = 0`. To restore a post, set `deleted = 0` in MySQL.
  - `POST /api/registrations/<currentRaceYear>`: public. It only accepts the columns in `registrationFields`, with string or boolean values, and returns 400 for anything else. In a transaction, it increments `racer_counters` and inserts into `registrations`. To add a form field, add the column to `registrationFields` too.
  - `POST /api/images/photo-data`: takes `{ filenames: [] }` and returns EXIF and GPS rows from `images.db` (SQLite through better-sqlite3, read-only). No page calls it yet.
  - `GET /rss.xml`: merges MySQL posts with `dist/static-posts.json`.
  - Any unmatched `/api` path returns a JSON 404. This handler must stay after every API route.
  - In production, it also serves `express.static("dist")`. Anything else gets `dist/404.html` with status 404; this handler must stay last. There is no single-page-app fallback, because every page is its own HTML file.
- [racers.js](racers.js): an Express router for registered racers, mounted after `auth.js`. Every route needs a login.
  - `GET /api/racers/years`: the years that have registrations, newest first. It is declared before `/:race_year`.
  - `GET /api/racers/:race_year`: every racer for that year, by racer number.
  - `GET /api/racer/:id`: one racer by `registrations.id`; `status: 404` if missing.
  - `POST /api/racer/:id`: updates any columns in `racerFields`; send only the ones that change. Each value is checked (type, length, email shape, real date, ENUM option) and anything invalid gets `status: 400` with nothing saved. Unknown keys, `racer_number` and `race_year` are ignored. Empty optional fields (`origin_city`) are stored as NULL. It returns the updated racer.
  - Reading needs `read-racer`; updating needs `edit-racer`. It uses `authorizeRequest`, exported from `auth.js`.
  - Responses send `birthday` as `YYYY-MM-DD` (formatted in SQL so time zones can't shift it) and the BOOL columns as real booleans.
  - `registrationFields` in `server.js`, for public sign-ups, is a separate list from `racerFields`.
- [analytics.js](analytics.js): an Express router for site analytics, mounted after `racers.js`. One `analytics` table (schema at the end of `db.sql`) holds one row per page view or interaction: `visitor_id`, `session_id`, `event_name`, `event_detail`, `path` (no query string or hash), `race_number` (from `/archive/stupor-bowl-N/`), `referrer_domain` (other sites only, domain only) and `device_type` (`mobile`/`desktop`, from `Sec-CH-UA-Mobile` or the user agent).
  - `POST /api/analytics`: public, always answers 204. It records in every environment, each into its own database: `npm run dev` writes local visits to the local MySQL, never to production. It stores nothing for `DNT: 1` or `Sec-GPC: 1`, for bots and empty user agents, for requests with a valid login cookie (`hasValidSession` from `auth.js`, no database call), or for invalid bodies. Inserts use `query(..., { log: false })` so page views don't flood the logs.
  - `GET /api/analytics/summary?days=` and `GET /api/analytics/journeys?days=` (or `?visitor=<uuid>`) need `read-analytics`. `days` is 7, 30, 90, 365 or 0 (all time); anything else means 30. Instead of `days`, both accept `from` and `to` (`YYYY-MM-DD`, both days included, at most ten years apart); a bad custom range gets `status: 400` with a message and runs no query. Days are grouped in fixed UTC-6, and custom ranges use the same days.
  - `POST /api/analytics/remove-oldest` needs `is-admin`: it deletes every row older than the oldest row plus six months.
- [auth.js](auth.js): an Express router mounted at the top level.
  - Routes: `/api/admin/login-attempt`, `logout`, `me` (GET), `new-user`, `new-post`, `edit-post` and `delete-post`.
  - `delete-post` takes `{ postId }`, needs the `delete-post` permission, and sets `deleted = 1`. It returns `data.affectedRows`: 1 if it deleted the post, 0 if the post doesn't exist or was already deleted. A `postId` that isn't a positive integer gets `status: 400`.
  - **The login is a cookie.** `login-attempt` sets `sb_session` to the JWT with `HttpOnly`, `SameSite=Strict`, `Path=/api`, a 14-day `Max-Age`, and `Secure` when `NODE_ENV=production`. The token never appears in a response body. `logout` clears the cookie; only the server can, since scripts can't see it.
    - `SameSite=Strict` is the CSRF protection. Keep admin routes JSON-only (`express.json()` ignores other content types), and don't loosen `SameSite` without adding CSRF tokens.
    - `login-attempt` returns `status: 500` (not 401) on a server error, so the login page can tell that apart from a wrong password.
  - `new-post` and `edit-post` require `title` and `content` to be strings (otherwise `status: 400` in the body), store the title as given and store the content through `sanitizePostContent()`. `new-post` sets `posted_by` to the logged-in user's id and ignores any `posted_by` in the body.
  - The JWT payload is only `{ id }`. Tokens are signed with `JWT_SECRET` (HS256) and last `tokenLifetime` (14 days). `login.astro` tells people "Logins last for 14 days", so change both together.
  - `verifyToken()` returns the verified payload or `null`. It accepts HS256 only.
  - `getUserFromToken(token)` verifies the token, then loads that user from `users` on every call. It returns `{ id, email, full_name, permissions }` or `null`. Tokens without a numeric `id`, such as the old 365-day ones, are refused. Database errors are thrown, not turned into `null`.
  - `authorizeRequest(req, actions)` reads the `sb_session` cookie and returns the user if they have every permission in `actions`, otherwise `null`. Call it inside the route's `try`, so a database outage returns an error instead of a 401.
  - `me` returns the current user, or `status: 401`. On a database error it returns `status: 500` instead, so pages don't log anyone out over an outage.
- [postContent.js](postContent.js): `sanitizePostContent(content)`, the one place that decides what HTML a post body may contain.
  - It uses `sanitize-html` with an allowlist: `p, br, h2, h3, strong, em, ul, ol, li, blockquote, a`. Links keep only `href` (`http`, `https` or `mailto`) and always get `rel="noopener noreferrer"`. `b` and `i` become `strong` and `em`.
  - Content with no formatting tags is treated as plain text: it is escaped, blank lines become `<p>`s and single line breaks become `<br>`s. Old posts go through this path.
  - It runs on save and again on read. `RichTextEditor` must not offer formatting outside this allowlist, or it will be stripped.
- [dbConnect.js](dbConnect.js): the mysql2 pool.
  - `query(sql, values, { log })` is a promise wrapper. It logs every formatted statement unless `log: false`.
  - `transaction(cb)` runs the queries in `cb` on one connection and rolls back if any of them fail.
  - `prepData(obj)` builds `columns`, `?` marks and `values` from an object's keys. **Only pass it server-built objects**, because the keys become SQL column names unescaped.
  - It also exports `apiRoute = "/api"`.
- [config/index.js](config/index.js): reads `.env` with dotenv. `JAWSDB_URL` may be a full `mysql://user:password@host:port/database` address (what Heroku sets when the JawsDB add-on is attached; everything is read from it) or a bare host name with `DB_USER`, `DB_PASS` and `DB_SCHEMA` (the local `.env`).
- [generate-exif-db.sh](generate-exif-db.sh) builds `dist/images.db` from `dist/images`. It needs `exiftool` and `sqlite3`, which Heroku installs from [Aptfile](Aptfile), and it skips the step if either is missing.
- [schema.sql](schema.sql) creates every MySQL table (the local database needs them too, `analytics` included) (`users`, `posts`, `registrations`, `racer_counters`, `analytics`), utf8mb4, with `CREATE TABLE IF NOT EXISTS` so it's safe to rerun. Use it to set up a new or empty database, and keep it in step when a table changes. It ends with a commented `INSERT` for the first admin; [scripts/hash-password.js](scripts/hash-password.js) (`node scripts/hash-password.js`) prints the bcrypt hash for it, reading the password without showing it.
- [db.sql](db.sql) is a scratch file of schema and queries. It is not a migration system. [curls.md](curls.md) has example curl calls, and [archive-sources.md](archive-sources.md) lists sources for archive content.

**API response convention:** most routes return `{ message, status, data }` with HTTP 200, even for errors. Clients check `data === null` or `status` in the body, not the HTTP status. Exceptions: `registrations` and `photo-data` use real 4xx/5xx statuses.

### Environment variables (`.env`, gitignored)

`JAWSDB_URL` (a full `mysql://` address, or just the MySQL host), `DB_USER`, `DB_PASS`, `DB_SCHEMA` (only needed with a bare host), `JWT_SECRET`, `PORT` (3004 locally; Heroku sets its own) and `NODE_ENV`.

### Permissions model

- `users.permissions` is a 16-character bit string.
- Each index maps to `permissionList` in `auth.js`: `is-admin, new-post, edit-post, delete-post, new-user, edit-user, delete-user, read-racer, edit-racer, read-analytics`.
- Index 0 (`is-admin`) grants everything.
- The server reads permissions from the `users` table on every admin request, so removing a user or changing their permissions takes effect immediately. Pages get the bit string from `GET /api/admin/me` on each load and use it only to show or hide admin links.

## Known issues / gotchas

- **Rendering posts:** titles, author names and dates are plain text; set them with `textContent`. Only `post.content`, which the API has sanitized, may go in with `innerHTML` (as in `LatestNews.astro`). Never put any other API field in `innerHTML`.
- **Missing pages and routes:**
  - The dashboard links to `/admin/new-user` and `/admin/edit-user`, which have no pages.
  - The nav links to `/about`, `/coverage` and `/contact`, which have no pages.
  - RSS items for database posts point to `/news/:id`, which has no page.
- **`PublishedOn.astro` doesn't work with RSS:** it puts `id="date-published"` on its `<div>` instead of the `<time>`, and the `<time>` has no text. No page uses it yet.
- **Logged secrets:** `query()` logs every SQL statement, including password hashes from `new-user`.
