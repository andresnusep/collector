// Compiles the app into dist/app.js, so browsers don't have to do it on every
// visit. The source files are classic scripts that share globals, so they are
// joined in order rather than bundled as modules.
//   npm run build            write dist/app.js and stamp index.html
//   npm run build -- --check fail if the committed build is out of date
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { transformSync } from 'esbuild';

const VENDOR = [
  'react/umd/react.production.min.js',
  'react-dom/umd/react-dom.production.min.js',
  '@supabase/supabase-js/dist/umd/supabase.js',
];
const SOURCES = [
  'data/records.js', 'data/audio-store.js', 'frames/ios-frame.jsx',
  ...['error-boundary', 'merge', 'backup', 'atoms', 'dot-wave', 'covers', 'collection', 'detail', 'set-builder',
    'tap-sync', 'mobile-sets', 'missing-bpm', 'mobile-stats', 'mobile-notes', 'mobile-set-shape', 'mobile-daily', 'mobile-dig', 'mobile', 'preview', 'discogs', 'discogs-info', 'record-form', 'analyze', 'advanced',
    'more', 'dashboard', 'profile', 'auth', 'sync', 'calendar', 'app', 'main',
  ].map(name => `components/${name}.jsx`),
];

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = SOURCES.map((path) => {
  // Top-level const/let become var: several files declare the same helper name,
  // and other files reach some of them through `window`.
  const code = read(path).replace(/^(const|let) /gm, 'var ');
  return transformSync(code, { loader: 'jsx', target: 'es2020', minify: true, sourcefile: path }).code;
}).join(';\n');
const js = [...VENDOR.map(path => read(`node_modules/${path}`)), app].join(';\n');

const hash = createHash('sha256').update(js).digest('hex').slice(0, 12);
const html = read('index.html').replace(/dist\/app\.js(\?v=\w+)?/, `dist/app.js?v=${hash}`);

if (process.argv.includes('--check')) {
  if (read('dist/app.js') !== js || read('index.html') !== html) {
    console.error('dist/app.js is out of date. Run `npm run build` and commit the result.');
    process.exit(1);
  }
} else {
  mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
  writeFileSync(new URL('dist/app.js', import.meta.url), js);
  writeFileSync(new URL('index.html', import.meta.url), html);
}
console.log(`dist/app.js ${(js.length / 1024).toFixed(0)} KB, v=${hash}`);
