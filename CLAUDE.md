# Kollector

Static React app served by GitHub Pages from the root of `main`. Pushing to `main` deploys.

- Source lives in `components/`, `data/` and `frames/`. The site loads `dist/app.js`, so after any
  source change run `npm install` (once) and `npm run build`, and commit `dist/app.js` and `index.html`.
- Files are classic scripts sharing globals, joined in the order listed in `build.mjs`.
  Add new files there.
- Write user data through `Sync` (`components/sync.jsx`). It queues every change on the device until
  Supabase confirms it.
