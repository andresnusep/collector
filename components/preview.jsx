// iTunes 30-second preview lookup. Free, no key. Cached per track.
// Uses a scored top-N match (not just the first result) so that the
// original version wins over remixes, live versions, karaoke, etc.
//
// Cache entry shape: { u: previewUrl | null, d: durationMs | null }.
// Old cache entries are plain strings (just the preview URL); we unwrap
// those on read so the cache stays backward-compatible across upgrades.

const CACHE_KEY = 'cs-itunes-cache';
// Bump when the matching algorithm changes — old wrong matches (piano
// covers, tribute-band hits) get flushed on next load instead of
// lingering in localStorage forever.
const CACHE_VERSION = 3;
const CACHE_VERSION_KEY = 'cs-itunes-cache-v';

(function migrateCache() {
  try {
    const stored = parseInt(localStorage.getItem(CACHE_VERSION_KEY) || '1', 10);
    if (stored < CACHE_VERSION) {
      localStorage.removeItem(CACHE_KEY);
      localStorage.setItem(CACHE_VERSION_KEY, String(CACHE_VERSION));
    }
  } catch {}
})();

function loadCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); }
  catch { return {}; }
}
function saveCache(c) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch {}
}

// Normalize a cache value to the new shape. Accepts legacy string entries.
function normalizeEntry(v) {
  if (v == null) return { u: null, d: null };
  if (typeof v === 'string') return { u: v, d: null };
  if (typeof v === 'object') return { u: v.u ?? null, d: v.d ?? null };
  return { u: null, d: null };
}

// Lowercase words without accents, "(2015 version)", "feat. …" or punctuation.
function normalize(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(feat|ft)\b.*$/, ' ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Share of words two texts have in common.
function overlap(a, b) {
  const wa = new Set(a.split(' ')), wb = new Set(b.split(' '));
  const both = [...wa].filter(x => wb.has(x)).length;
  return both / (wa.size + wb.size - both);
}

// How alike two words are, 0 to 1, by the letters to change.
function spelling(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

// 0 when it's another song. An artist's songs often share words ("Baila",
// "Baila conmigo"), so most of the title has to be the same.
const TITLE_NOISE = /\b(remaster(ed|izado)?|original|version|mix|mono|stereo|album|single|ep|lp|part|pt|parte)\b/g;
function titleMatch(a, b) {
  const clean = (t) => {
    const full = normalize(t);
    return full.replace(TITLE_NOISE, ' ').replace(/\s+/g, ' ').trim() || full;
  };
  const x = clean(a), y = clean(b);
  if (!x || !y) return 0;
  const tx = x.replace(/ /g, ''), ty = y.replace(/ /g, '');
  if (tx === ty) return 1;
  const nx = x.match(/\d+/g), ny = y.match(/\d+/g);
  if (nx && ny && nx.join() !== ny.join()) return 0; // part 1 isn't part 2
  const score = Math.max(overlap(x, y), spelling(tx, ty) >= 0.85 ? 0.85 : 0);
  return score >= 0.6 ? score : 0;
}

// "Bad Bunny & Benito Antonio Martínez Ocasio" → the whole and each name.
function artistNames(artist) {
  const parts = String(artist || '').split(/\s*[,&/+;]\s*|\s+(?:feat\.?|ft\.?|vs\.?|with|con|and|y|e|x)\s+/i);
  return [...new Set([artist, ...parts].map(normalize).filter(Boolean))];
}
function artistMatch(a, b) {
  let best = 0;
  for (const x of artistNames(a)) {
    for (const y of artistNames(b)) {
      if (x === y) return 1;
      const inside = ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);
      best = Math.max(best, inside ? 0.85 : overlap(x, y));
    }
  }
  return best;
}

// Words that signal a non-original version. Penalize if the user's title
// doesn't already contain one of them.
// Words that signal a non-original version. The list got expanded after
// users reported piano / electronic / orchestral covers winning over the
// real track — iTunes is full of "tribute" labels that name-check the
// original artist and ride the title through search.
const ALT_VERSION_WORDS = [
  'remix', 'live', 'karaoke', 'tribute', 'cover', 'instrumental',
  'acoustic', 'demo', 'edit', 'rework', 'reprise', 'radio edit',
  'extended', 'bootleg', 'vip mix', 'dub', 'a cappella', 'acapella',
  'piano', 'electronic', 'orchestral', 'symphonic', 'symphony',
  'lo-fi', 'lofi', 'lullaby', 'sleep', 'made famous by',
  'in the style of', 'as made famous', 'type beat', 'guitar version',
  'string quartet', 'reggae version', 'salsa version', 'cumbia version',
  'workout', 'spa', 'meditation', '8 bit', '8-bit', 'chiptune',
  'nightcore', 'slowed', 'sped up', 'reverb', 'mariachi version',
];

// Compilation / split-artist markers. On these records record.artist isn't
// the performer of any given track, so the hard artist gate must NOT apply —
// otherwise every preview on a comp gets rejected. We fall back to a
// title-led match instead.
const COMPILATION_ARTISTS = [
  'various', 'various artists', 'va', 'v/a', 'v.a.', 'compilation',
  'soundtrack', 'ost', 'original soundtrack', 'mixtape', 'unknown artist',
];

// Whole words: "spa" isn't in "Spanish", nor "live" in "Olive".
const hasWord = (text, words) => words.some(w => ` ${normalize(text)} `.includes(` ${normalize(w)} `));
const FAKE_ARTIST_WORDS = ['tribute', 'karaoke', 'cover', 'covers', 'made famous by', 'in the style of', 'lullaby'];

const isCompilation = (artist) => COMPILATION_ARTISTS.includes(normalize(artist))
  || COMPILATION_ARTISTS.includes(String(artist).trim().toLowerCase());

function scoreResult(r, wantArtist, wantTitle) {
  if (!r.previewUrl) return -Infinity; // no preview → useless
  const isComp = isCompilation(wantArtist);
  // Title and artist both have to be right: a different song by the same
  // artist is as wrong as the same title by someone else. On a compilation the
  // artist isn't known, so there only the very same title will do.
  const title = titleMatch(r.trackName, wantTitle);
  if (!title || (isComp && title < 1)) return -Infinity;
  const artist = isComp ? 1 : artistMatch(r.artistName, wantArtist);
  if (artist < 0.6 || (hasWord(r.artistName, FAKE_ARTIST_WORDS) && !hasWord(wantArtist, FAKE_ARTIST_WORDS))) return -Infinity;
  let score = title * 60 + artist * 40;
  // The marker can also hide in the album: "Piano Tribute to Bad Bunny". The
  // brackets count here, so "(Live)" does too.
  const about = `${r.trackName || ''} ${r.collectionName || ''}`.replace(/[()[\]]/g, ' ');
  if (!hasWord(wantTitle, ALT_VERSION_WORDS) && hasWord(about, ALT_VERSION_WORDS)) score -= 35;
  return score;
}

async function askApple(path) {
  const res = await fetch(`https://itunes.apple.com/${path}`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  return (await res.json()).results || [];
}
const searchApple = (term) =>
  askApple(`search?term=${encodeURIComponent(term)}&entity=song&limit=50`);

// The record's own tracklist on Apple, or [] when it isn't there. A search for
// songs only gives one or two per album, so it can miss the right one.
const albumSongs = new Map(); // record id → promise of its songs
function recordSongs(record) {
  if (!albumSongs.has(record.id)) {
    const isComp = isCompilation(record.artist);
    const asking = (async () => {
      // Found through its songs: the album search hides many real albums.
      const albums = await searchApple(isComp ? record.title : `${searchName(record.artist)} ${record.title}`);
      const best = albums.map(a => {
        const title = titleMatch(a.collectionName, record.title);
        const artist = isComp ? 1 : artistMatch(a.artistName, record.artist);
        const wrong = !title || artist < 0.6 || (isComp && title < 1) || hasWord(a.artistName, FAKE_ARTIST_WORDS);
        return { id: a.collectionId, s: wrong ? 0 : title + artist };
      }).sort((a, b) => b.s - a.s)[0];
      return best?.s ? askApple(`lookup?id=${best.id}&entity=song&limit=200`) : [];
    })();
    albumSongs.set(record.id, asking);
    asking.catch(() => albumSongs.delete(record.id)); // ask again next time
  }
  return albumSongs.get(record.id);
}

// The first name finds more than a long list of them.
const searchName = (artist) => artistNames(artist)[1] || artist;

// Returns { url, durationMs }, with a null url when iTunes doesn't have the
// song: no preview is better than another song. Throws when it can't be asked.
// durationMs comes from iTunes's trackTimeMillis on the winning hit, so we
// get a real duration for free every time a preview is looked up.
async function fetchPreviewMeta(artist, title, record) {
  if (!artist || !title) return { url: null, durationMs: null };
  const cleanTitle = String(title).replace(/\s*\([^)]*\)/g, '').trim() || title;
  // Compilations have no name to search with.
  const places = [
    record?.title && (() => recordSongs(record)),
    !isCompilation(artist) && (() => searchApple(`${searchName(artist)} ${cleanTitle}`)),
    () => searchApple(cleanTitle),
  ].filter(Boolean);
  for (const songs of places) {
    const best = (await songs())
      .map(r => ({ r, s: scoreResult(r, artist, cleanTitle) }))
      .sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < 40) continue;
    const ms = best.r.trackTimeMillis;
    return {
      // iTunes can say http://, which a secure page may not play.
      url: best.r.previewUrl.replace(/^http:\/\//i, 'https://'),
      durationMs: typeof ms === 'number' && ms > 0 ? ms : null,
    };
  }
  return { url: null, durationMs: null };
}

// Dispatch a global event so any listener (app.jsx) can backfill track.len
// without the preview code needing to know about React state.
function announceDuration(trackKey, durationMs) {
  if (!durationMs) return;
  try {
    window.dispatchEvent(new CustomEvent('cs-track-duration', {
      detail: { trackId: trackKey, durationMs, source: 'itunes' },
    }));
  } catch {}
}

async function getPreview(trackKey, artist, title, opts = {}) {
  let cache = loadCache();
  if (!opts.force && trackKey in cache) {
    const entry = normalizeEntry(cache[trackKey]);
    // Announce cached duration too — the app may have started after the
    // entry was first written, so the original event would have been missed.
    announceDuration(trackKey, entry.d);
    return entry.u;
  }
  let meta;
  // Not kept when iTunes couldn't be asked, so the next tap tries again.
  try { meta = await fetchPreviewMeta(artist, title, window.parseTrackId?.(trackKey)?.record); } catch { return null; }
  cache = loadCache(); // others may have been found meanwhile
  cache[trackKey] = { u: meta.url, d: meta.durationMs };
  saveCache(cache);
  announceDuration(trackKey, meta.durationMs);
  return meta.url;
}

// Read cached duration without triggering a network lookup. Returns null
// when the preview hasn't been fetched yet or the match had no duration.
function getPreviewDuration(trackKey) {
  const cache = loadCache();
  if (!(trackKey in cache)) return null;
  return normalizeEntry(cache[trackKey]).d;
}

// Clear cached preview entries. Pass a prefix like `r01-` to drop a
// whole record's entries (used by the Discogs refresh flow).
function clearPreviewCache(prefix) {
  const cache = loadCache();
  let changed = false;
  if (prefix) {
    for (const k of Object.keys(cache)) {
      if (k.startsWith(prefix)) { delete cache[k]; changed = true; }
    }
  } else {
    for (const k of Object.keys(cache)) delete cache[k];
    changed = true;
  }
  if (changed) saveCache(cache);
}

window.iTunesPreview = { getPreview, getPreviewDuration, clearPreviewCache };

// ─────────────────────────────────────────────────────────────────────────
// PreviewPlayButton — a small self-contained play/stop control usable in any
// track row (saved sets, set builder, etc.). It prefers an uploaded audio
// file (AudioStore) and falls back to the iTunes 30s preview. A single shared
// <audio> element is reused across every button, so starting one stops any
// other that's playing — no overlapping previews.
// ─────────────────────────────────────────────────────────────────────────
let __csSharedAudio = null;
function sharedAudio() {
  if (!__csSharedAudio) __csSharedAudio = new Audio();
  return __csSharedAudio;
}

function PreviewPlayButton({ trackKey, artist, title, size = 26 }) {
  // idle | loading | playing | unavailable
  const [status, setStatus] = React.useState('idle');
  const statusRef = React.useRef(status);
  statusRef.current = status;

  // When another button announces it's starting, reset ourselves to idle.
  React.useEffect(() => {
    const onOther = (e) => {
      if (e.detail?.key !== trackKey && (statusRef.current === 'playing' || statusRef.current === 'loading')) {
        setStatus('idle');
      }
    };
    window.addEventListener('cs-preview-play', onOther);
    return () => window.removeEventListener('cs-preview-play', onOther);
  }, [trackKey]);

  // Stop playback if this row unmounts mid-play.
  React.useEffect(() => () => {
    if (statusRef.current === 'playing') { try { sharedAudio().pause(); } catch {} }
  }, []);

  const stop = () => {
    try { sharedAudio().pause(); } catch {}
    setStatus('idle');
  };

  const start = async () => {
    setStatus('loading');
    // Tell every other button to stand down.
    window.dispatchEvent(new CustomEvent('cs-preview-play', { detail: { key: trackKey } }));
    let src = null;
    try { if (window.AudioStore) src = await window.AudioStore.getUrl(trackKey); } catch {}
    if (!src && window.iTunesPreview) {
      try { src = await window.iTunesPreview.getPreview(trackKey, artist, title); } catch {}
    }
    // A newer click may have superseded us while awaiting — bail if so.
    if (statusRef.current !== 'loading') return;
    if (!src) { setStatus('unavailable'); return; }
    const a = sharedAudio();
    a.src = src;
    a.onended = () => { if (statusRef.current === 'playing') setStatus('idle'); };
    try { await a.play(); setStatus('playing'); }
    catch { setStatus('unavailable'); }
  };

  const onClick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (status === 'playing' || status === 'loading') stop();
    else start();
  };

  const isPlaying = status === 'playing';
  const isLoading = status === 'loading';
  const unavailable = status === 'unavailable';

  return (
    <button
      onClick={onClick}
      onMouseDown={(e) => e.stopPropagation()}
      draggable={false}
      title={unavailable ? 'No preview available' : (isPlaying ? 'Stop' : 'Play 30s preview')}
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        border: '1px solid ' + (isPlaying ? 'var(--accent)' : 'var(--border)'),
        background: isPlaying ? 'var(--accent)' : 'transparent',
        color: isPlaying ? 'var(--on-accent)' : (unavailable ? 'var(--dim)' : 'var(--fg)'),
        cursor: unavailable ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(size * 0.42), lineHeight: 1, padding: 0,
        opacity: unavailable ? 0.4 : 1,
        transition: 'background 0.12s, border-color 0.12s',
      }}>
      {isLoading ? '…' : isPlaying ? '■' : unavailable ? '∅' : '▶'}
    </button>
  );
}

window.PreviewPlayButton = PreviewPlayButton;
