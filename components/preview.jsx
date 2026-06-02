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
const CACHE_VERSION = 2;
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

// Normalize for fuzzy comparison: strip "the ", punctuation, lowercase.
function normalize(s) {
  return String(s || '').toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\([^)]*\)/g, ' ')     // drop "(remastered)", "(2015 version)" etc.
    .replace(/\bfeat\.?\b.*$/i, ' ')  // drop "feat. …"
    .replace(/\bft\.?\b.*$/i, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Jaccard-ish word overlap, with exact-match + substring bonuses.
function similarity(a, b) {
  const na = normalize(a), nb = normalize(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.85;
  const wa = new Set(na.split(' ').filter(Boolean));
  const wb = new Set(nb.split(' ').filter(Boolean));
  if (!wa.size || !wb.size) return 0;
  const inter = [...wa].filter(x => wb.has(x)).length;
  const union = new Set([...wa, ...wb]).size;
  return inter / union;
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

function scoreResult(r, wantArtist, wantTitle) {
  if (!r.previewUrl) return -Infinity; // no preview → useless
  const artistSim = similarity(r.artistName || '', wantArtist);
  const titleSim = similarity(r.trackName || '', wantTitle);
  const isComp = COMPILATION_ARTISTS.includes(normalize(wantArtist));
  // Hard artist gate: a tribute/cover act that name-checks the real
  // artist in the album title can match the search query exactly while
  // having an entirely different artistName. Without this gate, a
  // "Doom Tribute Band" version of an MF Doom track sails through on
  // title alone. Skipped for compilations, where the album artist is
  // generic ("Various Artists") and the title is all we can trust.
  if (!isComp && artistSim < 0.5) return -Infinity;
  // Artist match matters more than title match (wrong artist = wrong song).
  // On a compilation, lean almost entirely on the title.
  let score = isComp
    ? titleSim * 90 + artistSim * 10
    : artistSim * 65 + titleSim * 35;
  const foundName = (r.trackName || '').toLowerCase();
  const foundCollection = (r.collectionName || '').toLowerCase();
  const wantName = String(wantTitle).toLowerCase();
  const wantsAlt = ALT_VERSION_WORDS.some(w => wantName.includes(w));
  if (!wantsAlt) {
    // Penalize hard when the alt-marker shows up in either the track
    // title OR the album/collection name — "Piano Tribute to Bad Bunny"
    // hides the marker in the album, not the song title.
    for (const w of ALT_VERSION_WORDS) {
      if (foundName.includes(w) || foundCollection.includes(w)) {
        score -= 35;
        break;
      }
    }
  }
  return score;
}

// Returns { url, durationMs } — null url when no confident match.
// durationMs comes from iTunes's trackTimeMillis on the winning hit, so we
// get a real duration for free every time a preview is looked up.
async function fetchPreviewMeta(artist, title) {
  if (!artist || !title) return { url: null, durationMs: null };
  const cleanTitle = String(title).replace(/\s*\([^)]*\)/g, '').trim();
  // For compilations the album artist ("Various Artists") would pollute the
  // search — drop it and search by title alone.
  const isComp = COMPILATION_ARTISTS.includes(normalize(artist));
  const term = (isComp ? cleanTitle : `${artist} ${cleanTitle}`).trim();
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=10`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { url: null, durationMs: null };
    const data = await res.json();
    const results = data.results || [];
    if (!results.length) return { url: null, durationMs: null };
    const scored = results
      .map(r => ({ r, s: scoreResult(r, artist, cleanTitle) }))
      .sort((a, b) => b.s - a.s);
    // Reject if the best match is still weak — better to show no preview
    // than a confidently-wrong one.
    // Higher floor than before (was 35). With the new hard artist gate
    // a low score now means *both* artist and title were shaky, which
    // is the case where wrong previews used to slip through.
    if (scored[0].s < 55) return { url: null, durationMs: null };
    const hit = scored[0].r;
    const durationMs = typeof hit.trackTimeMillis === 'number' && hit.trackTimeMillis > 0
      ? hit.trackTimeMillis : null;
    // iTunes returns previewUrl as http:// by default. Force https:// so
    // playing a preview from a secure page doesn't trigger mixed-content
    // warnings / blocks. The Apple CDN supports both schemes identically.
    const safeUrl = hit.previewUrl
      ? hit.previewUrl.replace(/^http:\/\//i, 'https://')
      : null;
    return { url: safeUrl, durationMs };
  } catch { return { url: null, durationMs: null }; }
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
  const cache = loadCache();
  if (!opts.force && trackKey in cache) {
    const entry = normalizeEntry(cache[trackKey]);
    // Announce cached duration too — the app may have started after the
    // entry was first written, so the original event would have been missed.
    announceDuration(trackKey, entry.d);
    return entry.u;
  }
  const meta = await fetchPreviewMeta(artist, title);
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
