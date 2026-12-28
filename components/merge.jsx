// Combining two versions of the same data. Pure functions, no React.

const isPlainObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Ignores key order (Postgres reorders keys) and treats undefined as absent.
function sameData(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => sameData(x, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => sameData(a[k], b[k]));
  }
  return a === undefined ? b === undefined : false;
}

// Three-way merge. `base` is what `mine` was edited from; `theirs` is what
// another device saved meanwhile. Both sets of changes are kept, and where the
// same field was changed on both sides, `mine` wins.
function mergeChanges(base, mine, theirs, field) {
  if (sameData(mine, theirs) || sameData(theirs, base)) return mine;
  if (sameData(mine, base)) return theirs;
  if (isPlainObject(mine) && isPlainObject(theirs)) {
    if (!isPlainObject(base)) return { ...theirs, ...mine };
    const out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = k === 'trackSnapshot' ? undefined : mergeChanges(base[k], mine[k], theirs[k], k);
      if (value !== undefined) out[k] = value;
    }
    // A set's snapshot describes its tracks, so it follows the merged list.
    if (mine.trackSnapshot || theirs.trackSnapshot) {
      const known = new Map([...(theirs.trackSnapshot || []), ...(mine.trackSnapshot || [])].map(t => [t.tid, t]));
      out.trackSnapshot = (out.trackIds || []).map(tid => known.get(tid) || { tid });
    }
    return out;
  }
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs)) {
    const all = [...base, ...mine, ...theirs];
    if (field === 'tracks') return mergeTracks(base, mine, theirs);
    if (all.every(x => x === null || typeof x !== 'object')) return mergeLists(base, mine, theirs);
    if (all.every(x => x?.id != null)) return mergeRows(base, mine, theirs);
  }
  return mine;
}

// Lists of ids: additions and removals from both sides, in the order of
// whichever side reordered it.
function mergeLists(base, mine, theirs) {
  const kept = (list) => list.filter(x => base.includes(x));
  const reordered = (list) => !sameData(kept(list), base.filter(x => list.includes(x)));
  const [first, second] = !reordered(mine) && reordered(theirs) ? [theirs, mine] : [mine, theirs];
  const out = first.filter(x => second.includes(x) || !base.includes(x));
  second.forEach((x, i) => {
    if (base.includes(x) || out.includes(x)) return;
    const before = second.slice(0, i).reverse().find(y => out.includes(y));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, x);
  });
  return out;
}

// Lists of rows with an id. Deleting loses to an edit made on the other side.
function mergeRows(base, mine, theirs) {
  const byId = (rows) => new Map(rows.map(r => [r.id, r]));
  const b = byId(base), m = byId(mine), t = byId(theirs);
  const out = [];
  for (const id of mergeIds(theirs, mine)) {
    const was = b.get(id), my = m.get(id), their = t.get(id);
    if (my && their) out.push(mergeChanges(was, my, their));
    else if (!was || !sameData(my || their, was)) out.push(my || their);
  }
  return out;
}
const mergeIds = (a, b) => new Set([...a, ...b].map(r => r.id));

// ─────────── Tracks ───────────
// A track is known by its place in the record ("d12-3"), so when a tracklist
// changes, everything that points at a track has to move with it.

const plainTitle = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// For each old track its place in the new list, or -1. By title first, so a
// track added at the start doesn't shift the rest.
function matchTracks(oldTracks, newTracks) {
  const map = oldTracks.map(() => -1);
  const free = new Set(newTracks.map((_, i) => i));
  const a = oldTracks.map(t => plainTitle(t.title)), b = newTracks.map(t => plainTitle(t.title));
  const sameNumber = (i, j) => !!oldTracks[i].n && oldTracks[i].n === newTracks[j].n;
  const longer = (x, y) => x.length > 2 && y.startsWith(`${x} `); // "Two" → "Two (Original Mix)"
  for (const fits of [
    (i, j) => a[i] === b[j] && sameNumber(i, j),
    (i, j) => !!a[i] && a[i] === b[j],
    (i, j) => longer(a[i], b[j]) || longer(b[j], a[i]),
    sameNumber,
    (i, j) => i === j && oldTracks.length === newTracks.length,
  ]) {
    oldTracks.forEach((_, i) => {
      if (map[i] >= 0) return;
      const j = [...free].find(j => fits(i, j));
      if (j !== undefined) { map[i] = j; free.delete(j); }
    });
  }
  return map;
}

const staysPut = (map) => map.every((to, from) => to === from);

function mergeTracks(base, mine, theirs) {
  const sameList = (x) => x.length === base.length
    && x.every((t, i) => t.n === base[i].n && t.title === base[i].title);
  if (sameList(mine) && sameList(theirs)) return base.map((t, i) => mergeChanges(t, mine[i], theirs[i]));
  // One side has a new tracklist: keep that, and carry the other's edits over.
  const mineLeads = sameList(theirs);
  const [lead, other] = mineLeads ? [mine, theirs] : [theirs, mine];
  const toLead = matchTracks(base, lead), toOther = matchTracks(base, other);
  const out = [...lead];
  base.forEach((was, i) => {
    const l = lead[toLead[i]], o = other[toOther[i]];
    if (!l || !o) return;
    const merged = mineLeads ? mergeChanges(was, l, o) : mergeChanges(was, o, l);
    out[toLead[i]] = { ...merged, n: l.n, title: l.title };
  });
  other.forEach((t, i) => {
    if (!toOther.includes(i) && !out.some(x => plainTitle(x.title) === plainTitle(t.title))) out.push(t);
  });
  return out;
}

// Where a track id points after its record's tracks moved; null if it's gone.
function movedTrackId(tid, recordId, map) {
  const cut = tid.lastIndexOf('-');
  if (tid.slice(0, cut) !== recordId) return tid;
  const to = map[Number(tid.slice(cut + 1))];
  return to >= 0 ? `${recordId}-${to}` : null;
}
const movedTrackIds = (list, recordId, map) =>
  [...new Set((list || []).map(tid => movedTrackId(tid, recordId, map)).filter(Boolean))];

// Good mixes live on records as { trackIndex: [track ids] }.
function movedMixes(record, recordId, map) {
  if (!record.mixes) return record;
  const mixes = {};
  for (const [i, list] of Object.entries(record.mixes)) {
    const key = record.id === recordId ? map[i] : i;
    if (key === undefined || key < 0) continue;
    mixes[key] = [...(mixes[key] || []), ...movedTrackIds(list, recordId, map)];
  }
  return sameData(mixes, record.mixes) ? record : { ...record, mixes };
}

Object.assign(window, { sameData, mergeChanges, mergeRows, matchTracks, staysPut, movedTrackIds, movedMixes });
