# The Lodge — notes for Claude Code

Private accountability dashboard for James and Maxwell. Static site deployed on Vercel from this repo (push to `main` = redeploy).

## Files
- `index.html` — the whole app. Template markup (inline styles only) between `<x-dc>` tags, plus a `<script data-dc-script>` block containing `class Component extends DCLogic { ... }` with all logic.
- `support.js` — runtime that renders index.html. Do not edit.
- `api/weekly-summary.js` — Saturday reading recap. GET returns the recap for the latest closed week (Sun–Sat, closes Sat 5 PM ET); the first call after close has Claude (`claude-opus-5-5`, effort low, structured JSON, `fallbacks: "default"`) summarize each person's book notes dated in that week, then stores it at `lodge:recap:<sunday>`. Idempotent: lock + max 4 attempts, last attempt stores raw notes. Does nothing until `ANTHROPIC_API_KEY` is set in Vercel. Cron in `vercel.json` (Sat 22:15 UTC). Page shows a Home card + a once-per-device pop-up (`jm-lodge-recap-seen`); hidden when nobody wrote notes.
- `lib/redis.js` — shared Upstash REST helper. `package.json` pins `@anthropic-ai/sdk`.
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
- Thoughts: sticky notes `{id, person, kind: 'quote'|'thought', text, source, color, date, createdAt}`.
- First connect on a device merges its local-only items into the shared table (it never overwrites them).
- Phone: `data-hide-sm` attribute hides an element under 600px (rule in the `<helmet>` style block).

## Standards
- 6 workouts/week, 12 books Dec 2026–Dec 2027. Week Sun–Sat, check-in deadline Saturday 5:00 PM ET. Check-in = weight + workouts only; blog posts are not part of the check-in and are never marked missed/red.
- Red (#D92D20 / #F04438) only for the countdown and anything missed or behind standard. No gamification.

## Test locally
`npx serve .` then open http://localhost:3000 (the header will say "Not synced" because `/api/items` only runs on Vercel; everything still saves in the browser).
