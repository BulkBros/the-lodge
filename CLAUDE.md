# The Lodge — notes for Claude Code

Private accountability dashboard for James and Maxwell. Static site deployed on Vercel from this repo (push to `main` = redeploy).

## Files
- `index.html` — the whole app. Template markup (inline styles only) between `<x-dc>` tags, plus a `<script data-dc-script>` block containing `class Component extends DCLogic { ... }` with all logic.
- `support.js` — runtime that renders index.html. Do not edit.
- `lib/redis.js` — shared Upstash REST helper.
- `api/items.js` — Vercel function: the shared store. GET all items, POST upsert list, DELETE ?id=. Uses Upstash Redis (Vercel Storage, env `KV_REST_API_URL` / `KV_REST_API_TOKEN`), one hash `lodge:items`. No npm dependencies.

## Template rules
- `{{ path }}` holes are dotted lookups only (no expressions). Compute values in `renderVals()` and return them by name.
- Loops: `<sc-for list="{{ items }}" as="item">`. Conditionals: `<sc-if value="{{ flag }}">`.
- Events: `onClick="{{ handler }}"`. Hover: `style-hover="..."`.
- Styles are inline; no CSS classes.

## Data
- `upd(fn)` mutates a copy of `state.data`, saves to localStorage, and syncs changed items to `/api/items`. The page re-reads every 10 s only while visible (keeps Upstash pay-as-you-go usage tiny). No password by James's choice: data isn't sensitive.
- Collections: checkins, books, posts, challenges, thoughts, days, categories.
- Books: status `finished` | `reading` | `past`. `past` (Read before) never counts toward the 12; optional `year`. Each book can carry `notes: [{id, text, date, createdAt}]` (owner-only edits), shown on the `book` page.
- Saturday reading recap (`recapFor()` in the page, no server, no AI by James's choice): each person's book notes dated in the most recent closed week (Sun–Sat, closes Sat 5 PM ET), grouped by book. Home card + once-per-device pop-up (`jm-lodge-recap-seen`); hidden when nobody wrote notes.
- Drafts (`drafts` collection, synced, shown only to the author): `{id, person, type: 'post'|'booknote'|'thought', ...fields, date, updatedAt}`. `autoSave()` runs on "Save for later", on every `go()` page change (pass `noSave` = true after publishing), on closing the sticky-note modal, and every 20 s. Book-note draft id is `booknote-<person>-<bookId>`. Publishing/adding removes the draft inside the same `upd()`.
- Notifications: header bell shows the other person's blog posts; unread = posted after `jm-lodge-notif-seen:<me>` (per device, default 7 days back). A toast pops once per new post (`jm-lodge-notif-toasted:<me>`), skipped while writing.
- Thoughts: sticky notes `{id, person, kind: 'quote'|'thought', text, source, color, date, createdAt}`.
- First connect on a device merges its local-only items into the shared table (it never overwrites them).
- Daily Cadence tab (`page === 'cadence'`): James's own Dec 13, 2026 – Jan 30, 2027 tracker, replacing his Google Sheet "Daily Cadence". Only shown when the device is set to James (`CZ_OWNER`); Maxwell never sees the tab and can't write to it (the data still sits in the shared store). One collection `cadence`: `day-<iso>` {h:{habit:true}, w, notes, payback}, `lift-<id>` {date, ex, sets, reps, wt|null}, `meas-<base1|base2|sat>`, `week-<sat>` {valcrest, teachly, training Y/N, finance Y/N, win, focus}, `rules` {text}. Logic in `czModel()` / `czVals()`. James's rules: 14 habits (PM session Mon–Thu only), Sundays = Sabbath (not scored, never break the streak), score = % of the day's habits, a finished day under 80% owes one extra Hyrox circuit (ticking "Payback done" clears one), streak = perfect (100%) days. Weight target 164 → 168 lb in a straight line over the 49 days; a week's target = average of its daily targets. Rocks read the latest Saturday check-in. Typed fields save after an 800 ms pause (`czType`). The page turns dark (header too, via `hd`) only on this tab; every other tab is pixel-identical to before.
- SVG `<text>` can't show `{{ }}` values (the runtime wraps them in an HTML `<span>`, which SVG ignores) — put chart labels in absolutely positioned HTML over the SVG, as the Daily Cadence chart does. The Fitness chart's axis labels have this bug.
- Phone: `data-hide-sm` attribute hides an element under 600px (rule in the `<helmet>` style block).

## Standards
- 6 workouts/week, 12 books Dec 2026–Dec 2027. Week Sun–Sat, check-in deadline Saturday 5:00 PM ET. Check-in = weight + workouts only; blog posts are not part of the check-in and are never marked missed/red.
- Red (#D92D20 / #F04438) only for the countdown and anything missed or behind standard. No gamification.

## Test locally
`npx serve .` then open http://localhost:3000 (the header will say "Not synced" because `/api/items` only runs on Vercel; everything still saves in the browser).
