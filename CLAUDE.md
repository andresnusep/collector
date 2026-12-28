# Kollector

Static React app served by GitHub Pages from the root of `main`. Pushing to `main` deploys.

- Source lives in `components/`, `data/` and `frames/`. The site loads `dist/app.js`, so after any
  source change run `npm install` (once) and `npm run build`, and commit `dist/app.js` and `index.html`.
- Files are classic scripts sharing globals, joined in the order listed in `build.mjs`.
  Add new files there.
- Write user data through `Sync` (`components/sync.jsx`). It queues every change on the device until
  Supabase confirms it.
  It merges with what other devices saved (`components/merge.jsx`), so pass the version an edit started
  from as `base`.
- A track id is `recordId-index`. Anything that reorders, adds or removes tracks must call `moveTracks`
  (`components/app.jsx`) so sets, good mixes and notes stay on the right track.
