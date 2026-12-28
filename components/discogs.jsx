// Discogs import — modal drawer + fetch logic.
// Uses a personal access token (Discogs → Settings → Developers → Generate new token).
// Token + username live in localStorage, plus the user's private Supabase auth
// metadata so a login entered on one device works on the others. Never put them
// in `profiles`: those rows are publicly readable.

function localDiscogsLogin() {
  return {
    username: localStorage.getItem('cs-discogs-user') || '',
    token: localStorage.getItem('cs-discogs-token') || '',
  };
}

// Save on this device and to the account. A failed account save isn't fatal:
// the login still works here.
async function saveDiscogsLogin(username, token) {
  if (username !== localStorage.getItem('cs-discogs-user')) localStorage.removeItem('cs-discogs-currency');
  localStorage.setItem('cs-discogs-user', username);
  localStorage.setItem('cs-discogs-token', token);
  if (!username || !token) return;
  try {
    const { error } = await window.supabaseClient.auth.updateUser({
      data: { discogs: { username, token } } });
    if (error) throw error;
  } catch (e) { console.warn('[discogs] login not saved to account', e?.message); }
}

// Bring this device in line with the account. The account copy wins; if there
// is none yet, this device's login is uploaded. Returns true when connected.
async function syncDiscogsLogin() {
  const local = localDiscogsLogin();
  try {
    const { data, error } = await window.supabaseClient.auth.getUser();
    if (error) throw error;
    const saved = data?.user?.user_metadata?.discogs;
    if (saved?.username && saved?.token) {
      localStorage.setItem('cs-discogs-user', saved.username);
      localStorage.setItem('cs-discogs-token', saved.token);
      return true;
    }
    if (local.username && local.token) await saveDiscogsLogin(local.username, local.token);
  } catch (e) { console.warn('[discogs] login not synced', e?.message); }
  return !!(local.username && local.token);
}

function DiscogsImportModal({ open, onClose, onImport, existingRecords }) {
  const [username, setUsername] = React.useState(() => localStorage.getItem('cs-discogs-user') || '');
  const [token, setToken] = React.useState(() => localStorage.getItem('cs-discogs-token') || '');
  const [refetchAll, setRefetchAll] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState({ page: 0, total: 0, imported: 0, skipped: 0, tracksDone: 0, tracksTotal: 0 });
  const [error, setError] = React.useState('');
  const [done, setDone] = React.useState(null); // { count, skipped }

  // Discogs IDs of records already in the collection — passed to
  // fetchDiscogsCollection so it can skip the slow per-release tracklist fetch
  // for anything the user already has. Must stay above the `!open` early
  // return so React's Rules of Hooks are satisfied (same hook order on
  // every render, regardless of `open`).
  // The login may have arrived from the account after this first mounted.
  React.useEffect(() => {
    if (!open) return;
    const login = localDiscogsLogin();
    setUsername(login.username); setToken(login.token);
  }, [open]);

  const existingIds = React.useMemo(() => {
    const s = new Set();
    for (const r of existingRecords || []) {
      if (r.discogsId != null) s.add(r.discogsId);
    }
    return s;
  }, [existingRecords]);

  if (!open) return null;

  const startImport = async () => {
    setError(''); setDone(null);
    if (!username.trim() || !token.trim()) { setError('Username and token are required.'); return; }
    setBusy(true);
    await saveDiscogsLogin(username.trim(), token.trim());
    try {
      const result = await fetchDiscogsCollection(username.trim(), token.trim(),
        (page, total, imported, tracksDone, tracksTotal, skipped) =>
          setProgress({ page, total, imported,
            skipped: skipped || 0,
            tracksDone: tracksDone || 0, tracksTotal: tracksTotal || 0 }),
        { existingIds, refetchAll });
      onImport(result.records);
      setDone({ count: result.records.length, skipped: result.skipped });
      if (result.incomplete) setError('Lost the connection to Discogs partway. Import again to get the rest.');
    } catch (e) {
      setError(e.message || 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      animation: 'fadeIn 0.15s ease',
    }}>
      <style>{`
        @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
      <div className="cs-form" onClick={(e) => e.stopPropagation()} style={{
        width: 460, maxWidth: '92vw', background: 'var(--panel)',
        border: '1px solid var(--border)', borderRadius: 12, padding: 24,
        color: 'var(--fg)', fontFamily: 'inherit',
        boxShadow: '0 30px 80px rgba(0,0,0,0.5)',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14,
        }}>
          <div>
            <div style={{
              fontFamily: 'inherit', fontSize: 12,
              color: 'var(--dim)',
            }}>Import</div>
            <h3 style={{ margin: '4px 0 0', fontSize: 26, fontWeight: 600, letterSpacing: -0.6 }}>
              From Discogs<span style={{ color: 'var(--accent)' }}>.</span>
            </h3>
          </div>
          <IconButton onClick={onClose} title="Close">{Icon.X}</IconButton>
        </div>

        <p style={{ fontSize: 13, color: 'var(--dim)', lineHeight: 1.5, margin: '0 0 18px' }}>
          Pulls your public collection from Discogs. Generate a personal access token at{' '}
          <a href="https://www.discogs.com/settings/developers" target="_blank" rel="noreferrer"
            style={{
              display: 'inline-block',
              padding: '1px 8px', borderRadius: 999,
              background: 'var(--accent)', color: 'var(--on-accent)',
              fontFamily: 'inherit', fontSize: 12,
              fontWeight: 600,
              textDecoration: 'none', whiteSpace: 'nowrap',
              verticalAlign: 'baseline',
            }}>discogs.com/settings/developers ↗</a>. Saved privately to your account, so it works on all your devices.
        </p>

        <Field label="Discogs username">
          <input value={username} onChange={(e) => setUsername(e.target.value)}
            disabled={busy} placeholder="your-username"
            style={inputStyle} />
        </Field>
        <Field label="Personal access token">
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)}
            disabled={busy} placeholder="abc123…"
            style={inputStyle} />
        </Field>

        {error && (
          <div style={{
            marginTop: 12, padding: '10px 12px', borderRadius: 8,
            background: 'color-mix(in oklab, #D3163A 15%, transparent)',
            border: '1px solid #D3163A', fontSize: 12, color: '#FFB3B3',
          }}>{error}</div>
        )}

        {!busy && !done && existingIds.size > 0 && (
          <label style={{
            display: 'flex', alignItems: 'center', gap: 8,
            fontSize: 12, color: 'var(--dim)', marginTop: 6, marginBottom: 4,
            cursor: 'pointer',
          }}>
            <input type="checkbox" checked={refetchAll}
              onChange={e => setRefetchAll(e.target.checked)}
              style={{ margin: 0 }} />
            Re-fetch all (slower — refreshes metadata for {existingIds.size} already-imported records)
          </label>
        )}

        {busy && (
          <div style={{
            marginTop: 14, padding: 12, border: '1px solid var(--border)', borderRadius: 8,
            fontFamily: 'inherit', fontSize: 12, color: 'var(--dim)',
          }}>
            {progress.tracksTotal > 0 && progress.tracksDone < progress.tracksTotal
              ? `Fetching tracklists · ${progress.tracksDone} of ${progress.tracksTotal}… (≈${Math.max(1, Math.ceil((progress.tracksTotal - progress.tracksDone) * 1.1 / 60))} min left)`
              : `Fetching page ${progress.page}${progress.total ? ` of ${progress.total}` : ''} · imported ${progress.imported}…`}
            {progress.skipped > 0 && (
              <div style={{ marginTop: 4, opacity: 0.7 }}>
                Skipping {progress.skipped} already imported.
              </div>
            )}
          </div>
        )}

        {done && (
          <div style={{
            marginTop: 14, padding: 12, borderRadius: 8,
            background: 'color-mix(in oklab, var(--accent) 12%, transparent)',
            border: '1px solid var(--accent)', fontSize: 13, color: 'var(--fg)',
          }}>
            {done.count === 0
              ? <>No records imported.</>
              : <>Imported <b>{done.count}</b> records with full tracklists.</>}
            {done.skipped > 0 && (
              <div style={{ marginTop: 4, fontSize: 12, color: 'var(--dim)' }}>
                {done.skipped} already-imported records left untouched. Use the
                Discogs pill on any album to refresh it individually.
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button onClick={onClose} style={secondaryBtnStyle}>
            {done ? 'Done' : 'Cancel'}
          </button>
          <button onClick={startImport} disabled={busy} style={{
            ...primaryBtnStyle, opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer',
          }}>
            {busy ? 'Importing…' : (done ? 'Import again' : 'Start import')}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: 'block', marginBottom: 12 }}>
      <div style={{
        fontFamily: 'inherit', fontSize: 12,
        color: 'var(--dim)', marginBottom: 5,
      }}>{label}</div>
      {children}
    </label>
  );
}

const inputStyle = {
  width: '100%', padding: '10px 12px', borderRadius: 8,
  background: 'var(--soft)', border: 'none',
  color: 'var(--fg)', fontSize: 13, fontFamily: 'inherit',
  outline: 'none', boxSizing: 'border-box',
};
const primaryBtnStyle = {
  flex: 1, padding: '10px', background: 'var(--accent)', color: 'var(--on-accent)',
  border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600,
  cursor: 'pointer', fontFamily: 'inherit',
};
const secondaryBtnStyle = {
  padding: '10px 16px', background: 'transparent', color: 'var(--fg)',
  border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, fontWeight: 600,
  cursor: 'pointer', fontFamily: 'inherit',
};

// ─────────── API ───────────

// Options:
//   existingIds  Set of discogsIds already in the library.
//   refetchAll   Also re-fetch the ones already in the library.
//   since        Only consider releases added on Discogs after this time (ms).
//                Used by the automatic check, so records deleted here on
//                purpose don't keep coming back.
// Returns { records, skipped, incomplete }. New records are fetched oldest
// first and the run stops at the first failure, so a dropped connection
// leaves nothing half-imported and the next run picks up where this ended.
async function fetchDiscogsCollection(username, token, onProgress, opts = {}) {
  const headers = { 'Authorization': `Discogs token=${token}` };
  const { existingIds = new Set(), refetchAll = false, since = 0 } = opts;
  const byId = new Map();

  // Step 1: paginate the collection, newest first, for basic_information
  let page = 1, totalPages = 1, reachedOld = false;
  while (page <= totalPages && !reachedOld) {
    const url = `https://api.discogs.com/users/${encodeURIComponent(username)}/collection/folders/0/releases?per_page=100&page=${page}&sort=added&sort_order=desc`;
    const res = await fetchWithRetry(url, { headers });
    if (!res.ok) {
      if (res.status === 401) throw new Error('Invalid token.');
      if (res.status === 404) throw new Error('User or collection not found.');
      throw new Error(`Discogs error: ${res.status}`);
    }
    const data = await res.json();
    totalPages = data.pagination?.pages || 1;
    for (const rel of data.releases || []) {
      const mapped = mapDiscogsRelease(rel);
      if (!mapped) continue;
      if (since && mapped.addedAt <= since) { reachedOld = true; continue; }
      if (!byId.has(mapped.discogsId)) byId.set(mapped.discogsId, mapped);
    }
    onProgress?.(page, totalPages, byId.size, 0, byId.size, 0);
    page++;
  }
  const all = [...byId.values()].sort((a, b) => a.addedAt - b.addedAt);

  // Step 2: some "new" records may already be in the cloud but not loaded on
  // this device. Take the cloud copy: importing them again would overwrite
  // their BPM, keys, ratings and notes.
  const unknown = all.filter(r => !existingIds.has(r.discogsId));
  const fromCloud = unknown.length
    ? await window.Sync.fetchRecordsByIds(unknown.map(r => r.id)) : [];
  const cloudIds = new Set(fromCloud.map(r => r.id));
  const toFetch = (refetchAll ? all : unknown).filter(r => !cloudIds.has(r.id));
  const skipped = all.length - toFetch.length - fromCloud.length;

  // Step 3: fetch full tracklist per release (throttled for 60 req/min limit)
  const fetched = [];
  let incomplete = false;
  for (let i = 0; i < toFetch.length; i++) {
    const rec = toFetch[i];
    try {
      const cur = await discogsCurrency(username, headers);
      const res = await fetchWithRetry(releaseUrl(rec.discogsId, cur), { headers });
      if (res.ok) {
        const full = await res.json();
        Object.assign(rec, releaseInfo(full, cur));
        const tracks = parseDiscogsTracklist(full, rec);
        if (tracks.length) rec.tracks = tracks;
        if (full.notes) rec.notes = full.notes;
        if (full.styles?.length && rec.genre === 'Unknown') rec.genre = full.styles[0];
      } else if (res.status !== 404) { // 404 = gone from Discogs; keep basic info
        incomplete = true; break;
      }
    } catch { incomplete = true; break; }
    fetched.push(rec);
    onProgress?.(totalPages, totalPages, toFetch.length, i + 1, toFetch.length, skipped);
    // Throttle: ~1.1s between calls keeps us under 60/min
    if (i < toFetch.length - 1) await new Promise(r => setTimeout(r, 1100));
  }

  return { records: [...fromCloud, ...fetched], skipped, incomplete };
}

// Lay a tracklist from Discogs over the one we have, track by track, so what
// the user filled in stays with its track. Returns the tracks and where each
// old one went. Tracks Discogs no longer lists stay at the end if anything of
// the user's hangs on them.
function mergeTracklist(old, incoming, inUse, combine) {
  const map = matchTracks(old, incoming);
  const tracks = incoming.map((t, j) => combine(t, old[map.indexOf(j)]));
  old.forEach((t, i) => {
    if (map[i] >= 0 || !(t.note || t.fav || t.rating || t.energy != null || inUse(i))) return;
    map[i] = tracks.push(t) - 1;
  });
  return { tracks, map };
}

// Merge a freshly imported record over one already in the library. Discogs
// wins for catalogue data; everything the user (or the BPM lookup) filled in
// stays. Returns { record, map }, see mergeTracklist.
function mergeImportedRecord(existing, incoming, inUse = () => false) {
  if (!existing) return { record: incoming };
  const old = existing.tracks || [];
  // A lone track named after the release is the "no tracklist" placeholder.
  const placeholder = incoming.tracks.length === 1
    && incoming.tracks[0].title === incoming.title && old.length > 0;
  const { tracks, map } = placeholder ? { tracks: old } : mergeTracklist(old, incoming.tracks, inUse,
    (t, prev) => prev ? { ...t, ...prev, n: t.n, title: t.title,
      len: t.len !== '0:00' ? t.len : prev.len } : t);
  return { map, record: {
    ...incoming,
    ...existing,
    artist: incoming.artist, title: incoming.title,
    year: incoming.year || existing.year,
    label: incoming.label || existing.label,
    catalog: incoming.catalog || existing.catalog,
    genre: incoming.genre !== 'Unknown' ? incoming.genre : existing.genre,
    styles: incoming.styles?.length ? incoming.styles : existing.styles,
    country: incoming.country || existing.country,
    market: incoming.market || existing.market,
    cover: { ...existing.cover, image: incoming.cover?.image || existing.cover?.image || null },
    notes: existing.notes || incoming.notes || '',
    tracks,
  } };
}

// ─────────── Library sync ───────────

const DISCOGS_CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const DISCOGS_RETRY_MS = 60 * 60 * 1000;

// Pulls new records from Discogs: on demand via sync(), and by itself about
// once a day while the app is open or when it's brought back to the front.
function useDiscogsSync({ records, ready, onImport }) {
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [lastAt, setLastAt] = React.useState(() =>
    Number(localStorage.getItem('cs-discogs-synced-at')) || 0);
  const latest = React.useRef({});
  latest.current = { records, onImport };
  const running = React.useRef(false);
  const lastTry = React.useRef(0);

  const sync = React.useCallback(async ({ auto = false } = {}) => {
    const username = localStorage.getItem('cs-discogs-user');
    const token = localStorage.getItem('cs-discogs-token');
    if (!username || !token || running.current) return;
    const recs = latest.current.records;
    const syncedAt = Number(localStorage.getItem('cs-discogs-synced-at')) || 0;
    const since = recs.reduce((max, r) =>
      r.discogsId != null ? Math.max(max, r.addedAt || 0) : max, syncedAt);
    if (auto && !since) return; // never imported: leave the first run to the user
    running.current = true;
    lastTry.current = Date.now();
    const startedAt = Date.now();
    setBusy(true); setMessage('Checking Discogs…');
    try {
      const result = await fetchDiscogsCollection(username, token,
        (page, pages, found, done, total) => {
          if (done) setMessage(`Adding ${done} of ${total}…`);
        },
        { existingIds: new Set(recs.map(r => r.discogsId).filter(x => x != null)),
          since: auto ? since : 0 });
      const n = result.records.length;
      if (n) latest.current.onImport(result.records);
      if (result.incomplete) {
        setMessage(`${n} added, then it stopped. Tap to continue`);
        return;
      }
      localStorage.setItem('cs-discogs-synced-at', String(startedAt));
      setLastAt(startedAt);
      setMessage(n ? `${n} new record${n === 1 ? '' : 's'} added` : 'Up to date');
    } catch (e) {
      setMessage(/invalid token/i.test(e.message || '')
        ? 'Discogs token not accepted' : "Couldn't check. Tap to retry");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const [, rerender] = React.useState(0);
  // Fetch the login from the account; true if this device is now connected.
  const connect = React.useCallback(async () => {
    const ok = await syncDiscogsLogin();
    rerender(n => n + 1);
    return ok;
  }, []);

  React.useEffect(() => {
    if (!ready) return;
    let stopped = false;
    const maybe = () => {
      if (stopped) return;
      if (document.visibilityState !== 'visible') return;
      const last = Number(localStorage.getItem('cs-discogs-synced-at')) || 0;
      if (Date.now() - last < DISCOGS_CHECK_EVERY_MS) return;
      if (Date.now() - lastTry.current < DISCOGS_RETRY_MS) return;
      sync({ auto: true });
    };
    connect().then(maybe);
    document.addEventListener('visibilitychange', maybe);
    const timer = setInterval(maybe, DISCOGS_RETRY_MS);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', maybe);
      clearInterval(timer);
    };
  }, [ready, sync, connect]);

  const login = localDiscogsLogin();
  return { busy, message, lastAt, sync, connect,
    connected: !!(login.username && login.token) };
}

async function fetchWithRetry(url, opts, attempt = 0) {
  const res = await fetch(url, opts);
  if (res.status === 429 && attempt < 3) {
    await new Promise(r => setTimeout(r, 5000 * (attempt + 1)));
    return fetchWithRetry(url, opts, attempt + 1);
  }
  return res;
}

function parseDiscogsTracklist(full, rec) {
  const list = full.tracklist || [];
  return list
    .filter(t => !t.type_ || t.type_ === 'track')
    .map((t, i) => ({
      n: t.position || `A${i + 1}`,
      title: t.title || 'Untitled',
      bpm: null, key: null,
      len: t.duration || '0:00',
      mood: '', energy: null,
    }));
}

function parseDiscogsRpm(formats) {
  // formats[].descriptions contains strings like "33 ⅓ RPM" / "45 RPM" / "78 RPM".
  // Numbers may be spelled out or use fractions ("⅓"). Also "33 1/3".
  for (const f of formats || []) {
    for (const d of f.descriptions || []) {
      const s = String(d).toLowerCase();
      if (!/rpm/.test(s)) continue;
      if (/78/.test(s)) return 78;
      if (/45/.test(s)) return 45;
      if (/33/.test(s)) return 33;
    }
  }
  return null; // unknown — caller defaults to 33
}

function mapDiscogsRelease(rel) {
  const info = rel.basic_information;
  if (!info) return null;
  const releaseId = info.id || rel.id;
  const artistNames = (info.artists || []).map(a => a.name.replace(/\s*\(\d+\)$/, '')).join(' & ') || 'Unknown';
  const label = info.labels?.[0]?.name || '';
  const catalog = info.labels?.[0]?.catno || '';
  const genre = info.genres?.[0] || info.styles?.[0] || 'Unknown';
  const rpm = parseDiscogsRpm(info.formats) || 33;
  const coverImage = (info.cover_image && !info.cover_image.includes('spacer.gif'))
    ? info.cover_image : null;

  // Hue from release id so procedural fallback looks varied
  const hue = (releaseId * 37) % 360;
  const shapes = ['stripes', 'circles', 'grid', 'halftone', 'waves'];
  const shape = shapes[releaseId % shapes.length];

  return {
    id: `d${releaseId}`,
    source: 'discogs',
    discogsId: releaseId,
    addedAt: Date.parse(rel.date_added) || Date.now(),
    artist: artistNames,
    title: info.title || 'Untitled',
    year: info.year || null,
    label, catalog,
    genre, styles: info.styles || [], mood: '', energy: null,
    bpm: null, key: null, rpm,
    cover: { hue, shape, image: coverImage },
    notes: '',
    value: 0,
    tracks: [{
      n: 'A1', title: info.title || 'Untitled',
      bpm: null, key: null, len: '0:00', mood: '',
      energy: null,
    }],
  };
}

async function fetchDiscogsRelease(record) {
  if (!record?.discogsId) throw new Error('This record was not imported from Discogs.');
  const token = localStorage.getItem('cs-discogs-token');
  if (!token) throw new Error('Discogs token not found. Open Import once to save it.');
  const headers = {
    'Authorization': `Discogs token=${token}`,
  };
  const cur = await discogsCurrency(localDiscogsLogin().username, headers);
  const res = await fetchWithRetry(releaseUrl(record.discogsId, cur), { headers });
  if (!res.ok) {
    if (res.status === 401) throw new Error('Invalid Discogs token.');
    if (res.status === 404) throw new Error('Release not found on Discogs.');
    if (res.status === 429) throw new Error('Discogs rate limit hit — try again in a minute.');
    throw new Error(`Discogs error: ${res.status}`);
  }
  return { ...await res.json(), currency: cur };
}

// Refresh a single record: label, catalog, tracklist and cover come from the
// release, user-entered fields (BPM, key, rating, notes, mood, energy) stay.
// Returns { record, map }, see mergeTracklist.
function mergeDiscogsIntoRecord(full, existing, inUse = () => false) {
  const artistNames = (full.artists || []).map(a => a.name.replace(/\s*\(\d+\)$/, '')).join(' & ')
    || existing.artist;
  const label = full.labels?.[0]?.name ?? existing.label;
  const catalog = full.labels?.[0]?.catno ?? existing.catalog;
  const genre = full.genres?.[0] || full.styles?.[0] || existing.genre;
  const rpm = parseDiscogsRpm(full.formats) || existing.rpm || 33;
  // /releases/:id returns images[] with uri; fall back to existing cover image.
  const coverImage = (full.images?.find(i => i.type === 'primary')?.uri)
    || full.images?.[0]?.uri
    || existing.cover?.image
    || null;

  const old = existing.tracks || [];
  const listed = (full.tracklist || []).filter(t => !t.type_ || t.type_ === 'track')
    .map((t, i) => ({ ...t, n: t.position || `A${i + 1}` }));
  const { tracks, map } = !listed.length ? { tracks: old } : mergeTracklist(old, listed, inUse,
    (t, prev = {}) => ({
      ...prev,
      n: t.n,
      title: t.title || prev.title || 'Untitled',
      len: t.duration || prev.len || '0:00',
      bpm: prev.bpm ?? null,
      key: prev.key || '',
      mood: prev.mood || '',
      energy: prev.energy ?? null,
      rating: prev.rating ?? null,
      note: prev.note || '',
      fav: !!prev.fav,
      bpmTried: false, // re-try auto BPM lookup since title may have changed
    }));

  return { map, record: {
    ...existing,
    ...releaseInfo(full, full.currency),
    artist: artistNames,
    title: full.title || existing.title,
    year: full.year || existing.year,
    label, catalog, genre, rpm,
    cover: { ...existing.cover, image: coverImage },
    notes: existing.notes || full.notes || '',
    tracks,
    discogsRefreshedAt: Date.now(),
  } };
}

Object.assign(window, { DiscogsImportModal, fetchDiscogsCollection, fetchDiscogsRelease,
  mergeDiscogsIntoRecord, mergeImportedRecord, useDiscogsSync, saveDiscogsLogin });
