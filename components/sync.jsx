// Supabase sync layer — thin data-access helpers.
// Row shape per table: { id?, user_id, data: jsonb, updated_at }.
// We store each domain object's JS shape in `data` for flexibility.

const sb = () => window.supabaseClient;

// ─────────── Outbox ───────────
// Every write is stored on this device first and removed only once Supabase
// confirms it, so a dropped connection or a closed tab can't lose an edit.
// One localStorage entry per row, holding its latest state and `base`: the
// version it was edited from. Another device may have saved the same row in the
// meantime, so sending merges the two (see mergeChanges) instead of replacing.

const RETRY_STEPS_MS = [5000, 15000, 60000];

const Outbox = (() => {
  const unstored = new Map(); // entries that didn't fit in localStorage
  const listeners = new Set();
  let status = { pending: 0, failing: false };
  let holds = 0, flushing = null, failures = 0, timer = null;
  // Objects taken from the cloud: they need no saving.
  const clean = new WeakSet();
  let onMerged = () => {};

  const prefix = () => `cs-ob-${window.__csUserId}-`;
  const read = (key) => localStorage.getItem(key) ?? unstored.get(key) ?? null;
  const keys = () => {
    if (!window.__csUserId) return [];
    const out = new Set([...unstored.keys()].filter(k => k.startsWith(prefix())));
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(prefix())) out.add(k);
    }
    return [...out];
  };
  const remove = (key) => { localStorage.removeItem(key); unstored.delete(key); };

  const publish = (failing = status.failing) => {
    const pending = keys().length;
    const next = { pending, failing: failing && pending > 0 };
    if (next.pending === status.pending && next.failing === status.failing) return;
    status = next;
    listeners.forEach(fn => fn());
  };
  const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(flush, ms); };

  const store = (key, op) => {
    const value = JSON.stringify(op);
    unstored.delete(key);
    localStorage.setItem(key, value);
    if (localStorage.getItem(key) !== value) { localStorage.removeItem(key); unstored.set(key, value); }
  };

  // ── What the cloud holds, as far as this device knows: `table:id` → the
  // row's updated_at. Tells which rows changed elsewhere, and tells a row
  // deleted on another device from one that was never uploaded.
  let seen = { user: null, rows: {} };
  const seenKey = () => `cs-seen-${window.__csUserId}`;
  const seenRows = () => {
    if (seen.user !== window.__csUserId) {
      let rows = {};
      try { rows = JSON.parse(localStorage.getItem(seenKey())) || {}; } catch {}
      seen = { user: window.__csUserId, rows };
    }
    return seen.rows;
  };
  const markSeen = (table, rows) => { // rows: { id, updated_at }, or { id, gone }
    const known = seenRows();
    for (const r of rows) {
      const key = `${table}:${r.id ?? ''}`;
      if (r.gone) delete known[key]; else known[key] = Date.parse(r.updated_at) || 0;
    }
    localStorage.setItem(seenKey(), JSON.stringify(known));
  };

  const pendingOp = (table, id) => {
    const value = window.__csUserId ? read(`${prefix()}${table}:${id ?? ''}`) : null;
    return value ? JSON.parse(value) : null;
  };

  // op: { table, id, data, base, remove }. Tables with one row per user have no id.
  const add = (op) => {
    if (!window.__csUserId) return;
    const waiting = pendingOp(op.table, op.id);
    // Still unsent: it was edited from whatever the first unsent edit was.
    const base = waiting ? waiting.base : op.base;
    if (!waiting && !op.remove && base && sameData(base, op.data)) return;
    store(`${prefix()}${op.table}:${op.id ?? ''}`, { ...op, base: op.remove ? undefined : base, at: Date.now() });
    publish();
    if (!status.failing) schedule(600); // also groups fast typing into one save
  };

  const send = async (key, user_id) => {
    const value = read(key);
    if (value == null) return true; // another tab already sent it
    const { table, id, data, base, remove: del } = JSON.parse(value);
    const run = async (query) => {
      const { data, error } = await query;
      if (error) throw error;
      return data;
    };
    try {
      if (del) {
        await run(sb().from(table).delete().eq('user_id', user_id).eq('id', id));
        if (read(key) === value) remove(key);
        markSeen(table, [{ id, gone: true }]);
      } else {
        const mine = sb().from(table).select('data, updated_at').eq('user_id', user_id);
        const cloud = id == null ? await run(mine.maybeSingle()) : (await run(mine.in('id', [id])))?.[0];
        const merged = cloud ? mergeChanges(base, data, cloud.data) : data;
        let updated_at = cloud?.updated_at;
        if (!cloud || !sameData(merged, cloud.data)) {
          updated_at = new Date().toISOString();
          const row = { user_id, data: merged, updated_at };
          await run(id == null
            ? sb().from(table).upsert(row, { onConflict: 'user_id' })
            : sb().from(table).upsert({ ...row, id }, { onConflict: 'user_id,id' }));
        }
        const later = read(key);
        if (later === value) remove(key);
        else if (later != null) { // edited meanwhile, on top of what was just sent: send again
          const op = JSON.parse(later);
          if (!op.remove) store(key, { ...op, base: data });
        }
        markSeen(table, [{ id, updated_at }]);
        if (!sameData(merged, data)) onMerged({ table, id, base: data, row: merged });
      }
      announce(SCOPES[table]);
      return true;
    } catch (e) {
      console.warn(`[sync] ${table} ${id ?? ''} not saved yet`, e?.message || e);
      return false;
    }
  };

  function flush() {
    clearTimeout(timer);
    if (!flushing && !holds && keys().length) flushing = sendAll();
  }

  async function sendAll() {
    await null; // so `flushing` is set before this can finish
    let ok = true;
    try {
      // Reads the stored session: works without a network round trip.
      const { data } = await sb().auth.getSession();
      const user_id = data?.session?.user?.id;
      if (!user_id || user_id !== window.__csUserId) throw new Error('No session');
      const todo = keys();
      for (let i = 0; i < todo.length; i += 6) {
        const results = await Promise.all(todo.slice(i, i + 6).map(k => send(k, user_id)));
        if (results.includes(false)) ok = false;
        if (!results.includes(true)) break; // nothing gets through: stop trying
      }
    } catch { ok = false; }
    flushing = null;
    failures = ok ? 0 : failures + 1;
    publish(!ok);
    if (!ok) schedule(RETRY_STEPS_MS[Math.min(failures, RETRY_STEPS_MS.length) - 1]);
    else if (keys().length) schedule(0);
  }

  window.addEventListener('online', () => flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flush();
  });

  return {
    add, flush,
    status: () => status,
    refresh: publish,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    // Pause sending while cloud data is loading, so nothing can leave the
    // outbox between the read and withPending() below. settled() waits for
    // what was already on its way.
    hold: () => { holds++; return () => { holds--; if (!holds) schedule(0); }; },
    settled: () => flushing,
    pendingOp, seenRows, markSeen,
    markClean: (x) => { if (x && typeof x === 'object') clean.add(x); return x; },
    isClean: (x) => !!x && typeof x === 'object' && clean.has(x),
    // Called with { table, id, base, row } when a save picked up changes from
    // another device: `base` is what this device sent, `row` the result.
    onMerged: (fn) => { onMerged = fn; return () => { onMerged = () => {}; }; },
    // Lay unsent changes over rows loaded from the cloud (or this device).
    withPending: (table, rows) => {
      const byId = new Map(rows.map(r => [r.id, r]));
      for (const key of keys()) {
        const op = JSON.parse(read(key));
        if (op.table !== table) continue;
        if (op.remove) byId.delete(op.id);
        else byId.set(op.id, byId.has(op.id) ? mergeChanges(op.base, op.data, byId.get(op.id)) : op.data);
      }
      return [...byId.values()];
    },
    // The same for tables with one row per user.
    withPendingRow: (table, row) => {
      const op = pendingOp(table);
      return !op ? row : row ? mergeChanges(op.base, op.data, row) : op.data;
    },
  };
})();

const SCOPES = { profiles: 'profile', records: 'records', saved_sets: 'savedSets',
  crates: 'crates', gigs: 'gigs', workspace: 'workspace' };

// These throw when the cloud can't be read. "Couldn't load" must never look
// like "you have nothing": the app would act on an empty library.
async function currentUserId() {
  const { data } = await sb().auth.getSession();
  const user_id = data?.session?.user?.id;
  if (!user_id) throw new Error('Not signed in.');
  return user_id;
}

// Supabase returns at most this many rows at once.
const PAGE_ROWS = 1000;

async function fetchRows(table, columns) {
  // Explicitly filter by user_id even though RLS would normally enforce it.
  // The public-readable policies (saved_sets is_public, profiles is_discoverable,
  // gigs is_public) added for the social feature mean RLS now lets a viewer
  // read OTHER users' rows too. Hydration must only pull the viewer's own
  // data — without this filter, a brand-new user would inherit any
  // discoverable/public data from across the app on first sign-in.
  const user_id = await currentUserId();
  const rows = [];
  for (;;) {
    const { data, error } = await sb().from(table).select(columns).eq('user_id', user_id)
      .order('id').range(rows.length, rows.length + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE_ROWS) return rows;
  }
}

// These give rows as { id, data, updated_at }.
const fetchAll = (table) => fetchRows(table, 'id, data, updated_at');

async function fetchSingleton(table) {
  // Same reasoning as fetchRows — explicit user_id filter so RLS's
  // public-read policies don't bleed another user's profile/workspace
  // into a newly-signed-in viewer's state.
  const { data, error } = await sb().from(table)
    .select('data, updated_at').eq('user_id', await currentUserId()).maybeSingle();
  if (error) throw new Error(`Could not load ${table}: ${error.message}`);
  return data ?? null;
}

// What changed in a table since this device last looked. `localIds` are the
// rows it has now. Returns { rows, gone }, gone being ids deleted elsewhere.
async function fetchChanges(table, localIds) {
  const known = Outbox.seenRows();
  const stamps = await fetchRows(table, 'id, updated_at');
  const inCloud = new Set(stamps.map(r => r.id));
  const changed = stamps.filter(r => !Date.parse(r.updated_at)
    || known[`${table}:${r.id}`] !== Date.parse(r.updated_at)).map(r => r.id);
  const user_id = await currentUserId();
  const rows = [];
  for (let i = 0; i < changed.length; i += 100) {
    const { data, error } = await sb().from(table).select('id, data, updated_at')
      .eq('user_id', user_id).in('id', changed.slice(i, i + 100));
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    rows.push(...(data || []));
  }
  return { rows, gone: deletedElsewhere(table, localIds, inCloud) };
}

// Rows that were in the cloud before and aren't now. Rows with an unsent
// change stay, and so does everything if the cloud suddenly looks empty:
// that is more likely a problem than someone deleting it all.
function deletedElsewhere(table, localIds, inCloud) {
  if (!inCloud.size && localIds.length > 3) return [];
  const known = Outbox.seenRows();
  return localIds.filter(id => !inCloud.has(id) && known[`${table}:${id}`] !== undefined
    && !Outbox.pendingOp(table, id));
}

// Cross-tab broadcast channel. Whenever this tab writes to a domain table,
// it announces which collection changed so peer tabs can re-fetch and stay
// in sync without having to poll. Falls back to a no-op stub on browsers
// that lack BroadcastChannel (older Safari).
const tabChannel = (typeof BroadcastChannel !== 'undefined')
  ? new BroadcastChannel('cs-data')
  : { postMessage: () => {}, addEventListener: () => {}, close: () => {} };

function announce(scope) {
  try { tabChannel.postMessage({ scope, t: Date.now() }); } catch {}
}

// Follows is a junction table — no JSONB data, just (follower_id,
// followed_id, created_at). Read/write helpers are bespoke since they
// don't fit the generic upsertRow/fetchAll pattern.
async function fetchFollowing(userId) {
  const { data, error } = await sb().from('follows')
    .select('followed_id').eq('follower_id', userId);
  if (error) { console.warn('[follows] fetch following', error); return []; }
  return (data || []).map(r => r.followed_id);
}
async function fetchFollowers(userId) {
  const { data, error } = await sb().from('follows')
    .select('follower_id').eq('followed_id', userId);
  if (error) { console.warn('[follows] fetch followers', error); return []; }
  return (data || []).map(r => r.follower_id);
}
async function follow(followedId) {
  const { data: auth } = await sb().auth.getUser();
  const followerId = auth?.user?.id;
  if (!followerId || followerId === followedId) return;
  const { error } = await sb().from('follows')
    .insert({ follower_id: followerId, followed_id: followedId });
  if (error) console.warn('[follows] insert', error);
}
async function unfollow(followedId) {
  const { data: auth } = await sb().auth.getUser();
  const followerId = auth?.user?.id;
  if (!followerId) return;
  const { error } = await sb().from('follows').delete()
    .eq('follower_id', followerId).eq('followed_id', followedId);
  if (error) console.warn('[follows] delete', error);
}

// Domain-specific helpers (just thin wrappers so callers read cleanly).
// Each write announces its scope so other tabs of the same user can
// re-fetch the affected collection.
const Sync = {
  fetchProfile:     () => fetchSingleton('profiles'),
  upsertProfile: (p, base) => Outbox.add({ table: 'profiles', data: p, base }),
  fetchRecords:     () => fetchAll('records'),
  // Unlike the fetches above this throws on failure: callers use it to decide
  // what is safe to import, so "couldn't check" must not look like "not there".
  fetchRecordsByIds: async (ids) => {
    const { data: auth } = await sb().auth.getUser();
    const user_id = auth?.user?.id;
    if (!user_id) throw new Error('Not signed in.');
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb().from('records').select('id, data')
        .eq('user_id', user_id).in('id', ids.slice(i, i + 100));
      if (error) throw new Error('Could not reach your cloud library.');
      out.push(...(data || []).map(row => row.data));
    }
    return out;
  },
  upsertRecord: (x, base) => Outbox.add({ table: 'records', id: x.id, data: x, base }),
  deleteRecord: (id) => Outbox.add({ table: 'records', id, remove: true }),
  fetchSavedSets:   () => fetchAll('saved_sets'),
  upsertSavedSet: (x, base) => Outbox.add({ table: 'saved_sets', id: x.id, data: x, base }),
  deleteSavedSet: (id) => Outbox.add({ table: 'saved_sets', id, remove: true }),
  fetchCrates:      () => fetchAll('crates'),
  upsertCrate: (x, base) => Outbox.add({ table: 'crates', id: x.id, data: x, base }),
  deleteCrate: (id) => Outbox.add({ table: 'crates', id, remove: true }),
  fetchGigs:        () => fetchAll('gigs'),
  upsertGig: (x, base) => Outbox.add({ table: 'gigs', id: x.id, data: x, base }),
  deleteGig: (id) => Outbox.add({ table: 'gigs', id, remove: true }),
  fetchWorkspace:   () => fetchSingleton('workspace'),
  fetchChanges, deletedElsewhere,
  upsertWorkspace: (w, base) => Outbox.add({ table: 'workspace', data: w, base }),
  // Follow graph (junction table, different shape from the rest)
  fetchFollowing,
  fetchFollowers,
  follow:           async (id) => { await follow(id); announce('follows'); },
  unfollow:         async (id) => { await unfollow(id); announce('follows'); },
  // Public reads — used by /u/{user_id} routes. No auth required because
  // RLS policies allow anon to read rows flagged public/discoverable.
  fetchPublicProfile: async (userId) => {
    const { data, error } = await sb().from('profiles')
      .select('data').eq('user_id', userId).maybeSingle();
    if (error) { console.warn('[profiles] fetch public', error); return null; }
    return data?.data ?? null;
  },
  fetchPublicSets: async (userId) => {
    const { data, error } = await sb().from('saved_sets')
      .select('id, data').eq('user_id', userId);
    if (error) { console.warn('[saved_sets] fetch public', error); return []; }
    return (data || []).map(r => r.data);
  },
  fetchPublicGigs: async (userId) => {
    const { data, error } = await sb().from('gigs')
      .select('id, data').eq('user_id', userId);
    if (error) { console.warn('[gigs] fetch public', error); return []; }
    return (data || []).map(r => r.data);
  },
  // Resolve a vanity slug → profile. Anon-readable through the same RLS
  // policy that gates is_discoverable, so signed-out visitors hitting
  // kollector.studio/{slug} can land on the public profile.
  fetchProfileBySlug: async (slug) => {
    if (!slug) return null;
    const { data, error } = await sb().from('profiles')
      .select('user_id, data')
      .eq('data->>slug', slug.toLowerCase())
      .maybeSingle();
    if (error) { console.warn('[profiles] fetchBySlug', error); return null; }
    return data ? { user_id: data.user_id, ...(data.data || {}) } : null;
  },
  // Pre-flight uniqueness check used by the EditProfileModal before save
  // so we surface "already taken" inline instead of as a write error.
  // Returns true if the slug is free OR already belongs to viewerUserId.
  isSlugAvailable: async (slug, viewerUserId) => {
    if (!slug) return true;
    const { data, error } = await sb().from('profiles')
      .select('user_id')
      .eq('data->>slug', slug.toLowerCase())
      .limit(1);
    if (error) { console.warn('[profiles] isSlugAvailable', error); return false; }
    if (!data || data.length === 0) return true;
    return data[0].user_id === viewerUserId;
  },
  // Discover DJs — used by the user-search UI. Returns minimal display rows
  // for any profile flagged is_discoverable. RLS already restricts what anon
  // can read, so this is safe even when called from a signed-out viewer.
  // Filtering by query happens client-side because the JSON shape doesn't
  // support a server-side full-text search without a tsvector column, which
  // is over-engineered for the early discoverable user count we'll have.
  searchProfiles: async (query) => {
    const { data, error } = await sb().from('profiles')
      .select('user_id, data').limit(200);
    if (error) { console.warn('[profiles] search', error); return []; }
    const q = (query || '').trim().toLowerCase();
    return (data || [])
      .filter(r => r.data && r.data.is_discoverable === true)
      .map(r => ({
        user_id: r.user_id,
        djName: r.data.djName || '',
        name: r.data.name || '',
        photo: r.data.photo || '',
        location: r.data.location || '',
        bio: r.data.bio || '',
        slug: r.data.slug || '',
      }))
      .filter(p => {
        if (!q) return true;
        const hay = `${p.djName} ${p.name} ${p.location}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (a.djName || a.name || '').localeCompare(b.djName || b.name || ''));
  },
  // Fetch a batch of profiles by id — used to render lists like "people I
  // follow" without N+1 queries.
  fetchProfilesByIds: async (ids) => {
    if (!ids || ids.length === 0) return [];
    const { data, error } = await sb().from('profiles')
      .select('user_id, data').in('user_id', ids);
    if (error) { console.warn('[profiles] fetchByIds', error); return []; }
    return (data || []).map(r => ({ user_id: r.user_id, ...(r.data || {}) }));
  },
  // Subscribe to peer-tab writes. Returns an unsubscribe fn.
  onPeerChange: (handler) => {
    const fn = (e) => { if (e && e.data && e.data.scope) handler(e.data.scope); };
    tabChannel.addEventListener('message', fn);
    return () => tabChannel.removeEventListener('message', fn);
  },
};

// Diff helper: for array state, sync only changed/added/removed items. What
// came from the cloud doesn't go back.
function diffArraySync({ prev, curr, getId, onUpsert, onDelete }) {
  const prevMap = new Map(prev.map(x => [getId(x), x]));
  const currMap = new Map(curr.map(x => [getId(x), x]));
  for (const x of curr) {
    const before = prevMap.get(getId(x));
    if (before !== x && !Outbox.isClean(x)) onUpsert(x, before);
  }
  for (const id of prevMap.keys()) {
    if (!currMap.has(id)) onDelete(id);
  }
}

// Debounce wrapper for singleton upserts.
// Shown only when something is wrong; says nothing while saving works.
function SyncNotice({ offline, onRetry, style }) {
  const [, update] = React.useState(0);
  React.useEffect(() => { Outbox.refresh(); return Outbox.subscribe(() => update(n => n + 1)); }, []);
  const { pending, failing } = Outbox.status();
  if (!offline && !failing) return null;
  const text = pending > 0
    ? `${pending} change${pending === 1 ? '' : 's'} saved on this device, not online yet`
    : "Can't reach your online library. Showing this device's copy";
  return (
    <div role="status" style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 14px',
      borderRadius: 8, background: '#0E0C0A', color: '#F4EFE6', fontSize: 13, ...style,
    }}>
      <span style={{ flex: 1 }}>{text}</span>
      <button onClick={() => { Outbox.flush(); onRetry(); }} style={{
        height: 40, padding: '0 14px', borderRadius: 6, border: 'none', flexShrink: 0,
        background: 'rgba(244,239,230,0.14)', color: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
      }}>Retry</button>
    </div>
  );
}

Object.assign(window, { Sync, Outbox, SyncNotice, diffArraySync });
