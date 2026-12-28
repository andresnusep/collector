// Main app shell

const NO_FILTERS = {
  key: 'All', bpmMin: null, bpmMax: null, yearMin: null, yearMax: null, onlyInSet: false, noBpm: false,
  style: 'All',
};

function CollectorStudio({ tweaks, setTweaks, user, onSignOut }) {
  const [isPhone, setIsPhone] = React.useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches);
  React.useEffect(() => {
    const mql = window.matchMedia('(max-width: 640px)');
    const handler = (e) => setIsPhone(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);
  // Whether this device has ever loaded the library, so its copy can be trusted.
  const [hadLocalCopy] = React.useState(() => localStorage.getItem('cs-loaded') != null);
  const [view, setView] = React.useState('collection'); // collection | set | sets | dashboard | calendar | profile
  const [viewingSetId, setViewingSetId] = React.useState(null);
  const [gigMode, setGigMode] = React.useState(false);
  const [gigResolved, setGigResolved] = React.useState(null); // optional override; null = use current set
  const [timelineView, setTimelineView] = React.useState(false);
  const [viewStyle, setViewStyle] = React.useState(tweaks.viewStyle || 'grid');
  const [selected, setSelected] = React.useState(null);
  // Set is an array of track IDs like "r01-2" — persisted to localStorage
  const [set, setSet] = React.useState(() => {
    const saved = localStorage.getItem('cs-set');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return [];
  });
  // Records are persisted too, so Discogs imports and manual edits survive reloads
  const [records, setRecords] = React.useState(() => {
    const saved = localStorage.getItem('cs-records');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return [];
  });
  const [search, setSearch] = React.useState('');
  const [genreFilter, setGenreFilter] = React.useState('All');
  const [advFilters, setAdvFilters] = React.useState(NO_FILTERS);
  const [crates, setCrates] = React.useState(() => {
    const saved = localStorage.getItem('cs-crates');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return [];
  });
  const [activeCrateId, setActiveCrateId] = React.useState(null);
  React.useEffect(() => { localStorage.setItem('cs-crates', JSON.stringify(crates)); }, [crates]);

  const [profile, setProfile] = React.useState(() => {
    const saved = localStorage.getItem('cs-profile');
    if (saved) { try { return window.migrateProfile(JSON.parse(saved)); } catch {} }
    const seed = window.migrateProfile(null);
    if (user) {
      seed.id = user.id;
      seed.name = user.user_metadata?.full_name || '';
      const avatar = user.user_metadata?.avatar_url || user.user_metadata?.picture;
      if (avatar) seed.photo = avatar;
    }
    return seed;
  });
  React.useEffect(() => { localStorage.setItem('cs-profile', JSON.stringify(profile)); }, [profile]);

  const [savedSets, setSavedSets] = React.useState(() => {
    const saved = localStorage.getItem('cs-saved-sets');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return [];
  });
  // Calendar entity, decoupled from sets. Each gig:
  //   { id, playedAt, venue, location, setId?, notes, status, is_public }
  // is_public uses snake_case to match the SQL RLS policy path.
  const [gigs, setGigs] = React.useState(() => {
    const saved = localStorage.getItem('cs-gigs');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return [];
  });
  React.useEffect(() => { localStorage.setItem('cs-gigs', JSON.stringify(gigs)); }, [gigs]);
  const [activeSetId, setActiveSetId] = React.useState(null);
  const [currentSetName, setCurrentSetName] = React.useState(() => localStorage.getItem('cs-current-name') || '');
  React.useEffect(() => { localStorage.setItem('cs-saved-sets', JSON.stringify(savedSets)); }, [savedSets]);
  React.useEffect(() => { localStorage.setItem('cs-current-name', currentSetName); }, [currentSetName]);

  // Un-highlight active saved set if the current set has diverged
  React.useEffect(() => {
    if (!activeSetId) return;
    const saved = savedSets.find(s => s.id === activeSetId);
    if (!saved) return;
    const same = saved.trackIds.length === set.length &&
      saved.trackIds.every((t, i) => t === set[i]);
    if (!same) setActiveSetId(null);
  }, [set, activeSetId, savedSets]);

  const saveCurrentSet = (name) => {
    const finalName = (name || currentSetName || '').trim() || `Set ${new Date().toLocaleDateString()}`;
    // If the active set id is still current, update in place instead of duplicating
    if (activeSetId && savedSets.some(s => s.id === activeSetId)) {
      setSavedSets(ss => ss.map(s => s.id === activeSetId
        ? { ...s, name: finalName, trackIds: [...set] } : s));
    } else {
      const id = `s${Date.now()}`;
      setSavedSets(ss => [...ss, { id, name: finalName, trackIds: [...set], createdAt: Date.now() }]);
    }
    // Reset the builder for a fresh new set
    setSet([]);
    setActiveSetId(null);
    setCurrentSetName('');
  };
  const openSavedSet = (id) => {
    setViewingSetId(id);
    setView('sets');
  };
  const loadIntoBuilder = (id) => {
    const saved = savedSets.find(s => s.id === id);
    if (!saved) return;
    if (set.length > 0 && !confirm('Replace current builder set with "' + saved.name + '"?')) return;
    setSet(saved.trackIds);
    setActiveSetId(id);
    setCurrentSetName(saved.name);
    setView('set');
  };
  const deleteSavedSet = (id) => {
    setSavedSets(ss => ss.filter(s => s.id !== id));
    if (activeSetId === id) setActiveSetId(null);
    if (viewingSetId === id) { setViewingSetId(null); setView('collection'); }
  };
  const renameSavedSet = (id, name) => {
    setSavedSets(ss => ss.map(s => s.id === id ? { ...s, name } : s));
    if (activeSetId === id) setCurrentSetName(name);
  };
  const updateSavedSetTracks = (id, trackIds) => {
    setSavedSets(ss => ss.map(s => s.id === id ? { ...s, trackIds } : s));
    if (activeSetId === id) setSet(trackIds);
  };
  // Records of a set that are already in the bag (phone packing list).
  const updateSavedSetPacked = (id, packed) => {
    setSavedSets(ss => ss.map(s => s.id === id ? { ...s, packed } : s));
  };
  const updateSavedSetGigs = (id, gigs) => {
    setSavedSets(ss => ss.map(s => s.id === id ? { ...s, gigs } : s));
  };
  // Flip is_public on a saved set so it does/doesn't surface on the public
  // DJ profile. Snake_case key matches the SQL RLS path data->>'is_public'.
  const toggleSavedSetPublic = (id, isPublic) => {
    setSavedSets(ss => ss.map(s => s.id === id ? { ...s, is_public: !!isPublic } : s));
  };

  // Toggle a single track in a specific saved set. Used by the per-track
  // add menu in the album detail drawer.
  const toggleTrackInSavedSet = (setId, recordId, trackIndex) => {
    const tid = `${recordId}-${trackIndex}`;
    setSavedSets(ss => ss.map(s => {
      if (s.id !== setId) return s;
      const has = (s.trackIds || []).includes(tid);
      return { ...s, trackIds: has
        ? s.trackIds.filter(x => x !== tid)
        : [...(s.trackIds || []), tid] };
    }));
  };

  // Create a new saved set seeded with a single track. Used by "+ New set"
  // in the per-track add menu so DJs can spin up a set without leaving the
  // album view.
  const createSetWithTrack = (name, recordId, trackIndex) => {
    const tid = `${recordId}-${trackIndex}`;
    const finalName = (name || '').trim() || `Set ${new Date().toLocaleDateString()}`;
    const id = `s${Date.now()}`;
    setSavedSets(ss => [...ss, {
      id, name: finalName, trackIds: [tid], createdAt: Date.now(),
    }]);
    return id;
  };

  // Create a saved set, empty or with some tracks already in it.
  const createEmptySet = (name, trackIds = []) => {
    const finalName = (name || '').trim() || `Set ${new Date().toLocaleDateString()}`;
    const id = `s${Date.now()}`;
    setSavedSets(ss => [...ss, {
      id, name: finalName, trackIds, createdAt: Date.now(),
    }]);
    return id;
  };

  // Gig CRUD — operate on the new top-level gigs state. Phase 1's migration
  // already lifted nested saved_sets.gigs[] into here; from now on this is
  // the source of truth for the calendar.
  const addGig = (gig) => setGigs(gs => [...gs, gig]);
  const updateGig = (gig) => setGigs(gs => gs.map(g => g.id === gig.id ? gig : g));
  const deleteGig = (id) => setGigs(gs => gs.filter(g => g.id !== id));

  const newCrate = (name, firstRecordId) => {
    const id = `c${Date.now()}`;
    setCrates(cs => [...cs, { id, name, recordIds: firstRecordId ? [firstRecordId] : [] }]);
    return id;
  };
  const deleteCrate = (id) => {
    setCrates(cs => cs.filter(c => c.id !== id));
    if (activeCrateId === id) setActiveCrateId(null);
  };
  const renameCrate = (id, name) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    setCrates(cs => cs.map(c => c.id === id ? { ...c, name: trimmed } : c));
  };
  const addToCrate = (crateId, recordId) => {
    setCrates(cs => cs.map(c => c.id === crateId
      ? { ...c, recordIds: c.recordIds.includes(recordId) ? c.recordIds : [...c.recordIds, recordId] }
      : c));
  };
  const removeFromCrate = (crateId, recordId) => {
    setCrates(cs => cs.map(c => c.id === crateId
      ? { ...c, recordIds: c.recordIds.filter(r => r !== recordId) } : c));
  };
  const [swipeIndex, setSwipeIndex] = React.useState(0);
  // Phone companion panel on the desktop view was removed — the phone version
  // is its own first-class view now (auto-swapped in by the isPhone branch).
  const [importOpen, setImportOpen] = React.useState(false);
  const [analyzeOpen, setAnalyzeOpen] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(null); // record being edited or null for new
  const [findDjsOpen, setFindDjsOpen] = React.useState(false);

  // Track ids are places in a tracklist, so when a record's tracks move,
  // everything that points at them moves along. `map`: old place → new, or -1.
  const moveTracks = (recordId, map) => {
    if (!map || staysPut(map)) return;
    setRecords(cur => cur.map(r => movedMixes(r, recordId, map)));
    const move = (list) => {
      const next = movedTrackIds(list, recordId, map);
      return sameData(next, list) ? list : next;
    };
    setSavedSets(ss => ss.map(s => {
      const trackIds = move(s.trackIds);
      return trackIds === s.trackIds ? s : { ...s, trackIds };
    }));
    setSet(move);
    window.iTunesPreview?.clearPreviewCache?.(`${recordId}-`);
    window.AudioStore?.move?.(recordId, map).catch(() => {});
    window.dispatchEvent(new CustomEvent('cs-tracks-moved', { detail: { recordId, map } }));
  };
  // A track that vanished from Discogs stays if a set or a good mix uses it.
  const trackInUse = (recordId) => {
    const used = new Set([...local.current.set,
      ...local.current.savedSets.flatMap(s => s.trackIds || []),
      ...local.current.records.flatMap(r => Object.entries(r.mixes || {})
        .flatMap(([i, list]) => list.length ? [`${r.id}-${i}`, ...list] : []))]);
    return (i) => used.has(`${recordId}-${i}`);
  };

  const handleDiscogsImport = (imported) => {
    const have = new Map(local.current.records.map(r => [r.id, r]));
    const moved = [];
    for (const r of imported) {
      const { record, map } = window.mergeImportedRecord(have.get(r.id), r, trackInUse(r.id));
      have.set(r.id, record);
      moved.push([r.id, map]);
    }
    setRecords([...have.values()]);
    moved.forEach(([id, map]) => moveTracks(id, map));
  };

  const openNewRecord = () => { setEditing(null); setFormOpen(true); };
  const openEditRecord = (r) => { setEditing(r); setFormOpen(true); };
  // `initial` is the record as the form opened it, `map` where its tracks went.
  const saveRecord = (rec, initial, map) => {
    setRecords(cur => cur.some(r => r.id === rec.id)
      ? cur.map(r => r.id === rec.id ? mergeChanges(initial, rec, r) : r)
      : [rec, ...cur]);
    moveTracks(rec.id, map);
  };
  // Keep the record open in the detail drawer up to date.
  React.useEffect(() => {
    setSelected(s => (s && records.find(r => r.id === s.id)) || s);
  }, [records]);
  // Treat a track's `len` as "empty" if it's falsy or the "0:00" placeholder
  // that Discogs leaves when it has no duration data. Used by every place
  // that backfills duration so we don't clobber a Discogs-sourced real value.
  const isEmptyLen = (s) => !s || s === '0:00' || s === '0:0';

  const applyAnalysis = (updates) => {
    setRecords(cur => cur.map(r => {
      const ups = updates[r.id];
      if (!ups?.length) return r;
      const tracks = r.tracks.map((t, i) => {
        const u = ups.find(x => x.trackIndex === i);
        if (!u) return t;
        return {
          ...t,
          bpm: u.bpm ?? t.bpm,
          key: u.key ?? t.key,
          // Only backfill len when we have a fresh value AND the existing slot is empty.
          len: (u.len && isEmptyLen(t.len)) ? u.len : t.len,
        };
      });
      const bpms = tracks.map(t => t.bpm).filter(b => b != null);
      const avgBpm = bpms.length ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : r.bpm;
      const firstKey = tracks.find(t => t.key)?.key || r.key;
      return { ...r, tracks, bpm: r.bpm ?? avgBpm, key: r.key || firstKey };
    }));
  };

  // Per-track BPM/key refresh. Looks up the single track via the edge function
  // and applies the result through the same pipeline as bulk analysis. Also
  // backfills duration when the lookup returns a lengthMs (MB/AB/GSBPM all
  // provide it when available).
  const refreshTrackBpm = async (recordId, trackIndex) => {
    const rec = records.find(r => r.id === recordId);
    if (!rec) return null;
    const t = rec.tracks[trackIndex];
    if (!t) return null;
    const result = await window.lookupGetSongBpm(rec.artist, t.title || rec.title);
    if (!result) return null;
    const hasAny = result.bpm != null || result.key || result.len;
    if (!hasAny) return null;
    applyAnalysis({ [recordId]: [{ trackIndex,
      bpm: result.bpm, key: result.key, len: result.len }] });
    return result;
  };

  // Album-level BPM refresh. Walks every track that's missing BPM and calls
  // the per-track lookup sequentially with a 1.1s throttle to stay under
  // MusicBrainz's 1 req/s limit. Returns { hits, fails } and reports progress
  // through onProgress(done, total).
  const refreshAlbumBpms = async (record, onProgress) => {
    const missingIdx = record.tracks
      .map((t, i) => (t.bpm == null ? i : -1))
      .filter(i => i >= 0);
    if (missingIdx.length === 0) return { hits: 0, fails: 0 };
    let hits = 0, fails = 0;
    for (let k = 0; k < missingIdx.length; k++) {
      const i = missingIdx[k];
      try {
        const r = await refreshTrackBpm(record.id, i);
        if (r && r.bpm != null) hits++; else fails++;
      } catch {
        fails++;
      }
      onProgress && onProgress(k + 1, missingIdx.length);
      // Throttle between requests (last one can skip the wait).
      if (k < missingIdx.length - 1) await new Promise(r => setTimeout(r, 1100));
    }
    return { hits, fails };
  };

  const rateTrack = (recordId, trackIndex, rating) => {
    setRecords(cur => cur.map(r => {
      if (r.id !== recordId) return r;
      const tracks = r.tracks.map((t, i) => i === trackIndex ? { ...t, rating } : t);
      return { ...r, tracks };
    }));
    if (selected && selected.id === recordId) {
      setSelected(s => ({ ...s, tracks: s.tracks.map((t, i) =>
        i === trackIndex ? { ...t, rating } : t) }));
    }
  };

  // Album-level star rating (1–5). Stored as record.rating; used in the
  // detail header replacing the old per-track stars.
  const rateRecord = (recordId, rating) => {
    setRecords(cur => cur.map(r => r.id === recordId ? { ...r, rating } : r));
    if (selected && selected.id === recordId) {
      setSelected(s => ({ ...s, rating }));
    }
  };

  // Per-track energy rank (1–5). Replaces the old per-track stars: 1–2 chill,
  // 3 mid, 4–5 peak. Color-coded in the row.
  const setTrackEnergy = (recordId, trackIndex, energy) => {
    setRecords(cur => cur.map(r => {
      if (r.id !== recordId) return r;
      const tracks = r.tracks.map((t, i) => i === trackIndex ? { ...t, energy } : t);
      return { ...r, tracks };
    }));
    if (selected && selected.id === recordId) {
      setSelected(s => ({ ...s, tracks: s.tracks.map((t, i) =>
        i === trackIndex ? { ...t, energy } : t) }));
    }
  };

  // Save a tempo tapped in Sync. Also fills the album BPM if it has none.
  const setTrackBpm = (recordId, trackIndex, bpm) => {
    setRecords(cur => cur.map(r => r.id !== recordId ? r : {
      ...r, bpm: r.bpm ?? bpm,
      tracks: r.tracks.map((t, i) => i === trackIndex ? { ...t, bpm } : t),
    }));
  };

  const toggleFavorite = (recordId, trackIndex) => {
    setRecords(cur => cur.map(r => r.id !== recordId ? r : {
      ...r, tracks: r.tracks.map((t, i) => i === trackIndex ? { ...t, fav: !t.fav } : t),
    }));
  };

  const setTrackNote = (recordId, trackIndex, note) => {
    setRecords(cur => cur.map(r => r.id !== recordId ? r : {
      ...r, tracks: r.tracks.map((t, i) => i === trackIndex ? { ...t, note } : t),
    }));
  };

  // Remember two tracks as a good mix, or forget it. Kept on one of the two
  // records as mixes: { trackIndex: [other track ids] }; see mixPartners.
  const toggleMix = (tid, otherTid) => setRecords(cur => {
    const good = mixPartners(cur, tid).includes(otherTid);
    const [id, index] = splitTrackId(tid), [otherId, otherIndex] = splitTrackId(otherTid);
    const edit = (r, i, fn) => ({ ...r, mixes: { ...r.mixes, [i]: fn(r.mixes?.[i] || []) } });
    return cur.map(r => {
      if (!good) return r.id === id ? edit(r, index, list => [...list, otherTid]) : r;
      if (r.id === id) r = edit(r, index, list => list.filter(x => x !== otherTid));
      if (r.id === otherId) r = edit(r, otherIndex, list => list.filter(x => x !== tid));
      return r;
    });
  });

  const deleteRecord = (id) => {
    setRecords(cur => cur.filter(r => r.id !== id));
    setSet(s => s.filter(tid => !tid.startsWith(`${id}-`)));
    if (selected?.id === id) setSelected(null);
  };

  // Refresh a single album from Discogs (authoritative tracklist, cover,
  // label, catalog, RPM, genre). Preserves BPM/key/rating/notes.
  const refreshDiscogsRecord = async (record) => {
    const release = await window.fetchDiscogsRelease(record);
    // The record as it is now: it may have been edited while waiting.
    const latest = local.current.records.find(r => r.id === record.id) || record;
    const { record: updated, map } = window.mergeDiscogsIntoRecord(release, latest, trackInUse(record.id));
    setRecords(cur => cur.map(r => r.id === updated.id ? updated : r));
    moveTracks(updated.id, map);
    window.iTunesPreview?.clearPreviewCache?.(`${updated.id}-`);
    return updated;
  };

  React.useEffect(() => { setViewStyle(tweaks.viewStyle); }, [tweaks.viewStyle]);
  React.useEffect(() => { localStorage.setItem('cs-set', JSON.stringify(set)); }, [set]);
  React.useEffect(() => {
    localStorage.setItem('cs-records', JSON.stringify(records));
    window.RECORDS = records; // keep global in sync for parseTrackId
  }, [records]);

  // ── Supabase sync ──────────────────────────────────────────────────────
  // hydrated = the cloud copy has been loaded and merged. Until then the app
  // runs on this device's copy, and edits are still queued by the effects
  // below because these refs start at that copy.
  const [hydrated, setHydrated] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [loadAttempt, setLoadAttempt] = React.useState(0);
  const prevRecordsRef = React.useRef(records);
  const prevSetsRef = React.useRef(savedSets);
  const prevCratesRef = React.useRef(crates);
  const prevGigsRef = React.useRef(gigs);
  const prevProfileRef = React.useRef(profile);
  const local = React.useRef({});
  local.current = { records, savedSets, crates, gigs, set, activeSetId, currentSetName, profile };

  // Take on the cloud's builder state without writing it straight back.
  const prevWorkspaceRef = React.useRef(JSON.stringify([set, activeSetId, currentSetName]));
  const applyWorkspace = (w) => {
    const now = local.current;
    const next = [
      Array.isArray(w.set) ? w.set : now.set,
      w.activeSetId !== undefined ? w.activeSetId : now.activeSetId,
      typeof w.currentSetName === 'string' ? w.currentSetName : now.currentSetName,
    ];
    prevWorkspaceRef.current = JSON.stringify(next);
    setSet(next[0]); setActiveSetId(next[1]); setCurrentSetName(next[2]);
  };

  // Hydrate from Supabase on mount. If cloud is empty but we have local data,
  // migrate local data up so first-time users don't lose what they already built.
  React.useEffect(() => {
    if (!user || hydrated) return;
    let cancelled = false;
    let retry = null;
    const release = window.Outbox.hold();
    (async () => {
      await window.Outbox.settled();
      const cloud = await Promise.all([
        window.Sync.fetchProfile(),
        window.Sync.fetchRecords(),
        window.Sync.fetchSavedSets(),
        window.Sync.fetchCrates(),
        window.Sync.fetchWorkspace(),
        window.Sync.fetchGigs(),
      ]);
      if (cancelled) return;
      // Unsent edits win over the cloud. Everything from here to the setters
      // is synchronous, so no edit can slip in between.
      const { withPending, withPendingRow, markSeen } = window.Outbox;
      const data = (rows) => rows.map(row => row.data);
      const cloudProfile = withPendingRow('profiles', cloud[0]?.data);
      const cloudWorkspace = withPendingRow('workspace', cloud[4]?.data);
      const cloudRecords = withPending('records', data(cloud[1]));
      const cloudSets = withPending('saved_sets', data(cloud[2]));
      const cloudCrates = withPending('crates', data(cloud[3]));
      const cloudGigs = withPending('gigs', data(cloud[5]));
      const { profile, set, activeSetId, currentSetName } = local.current;
      // This device's rows, less the ones another device has deleted.
      const localRows = (table, rows, cloudRows) => {
        const gone = new Set(window.Sync.deletedElsewhere(table, rows.map(x => x.id),
          new Set(cloudRows.map(x => x.id))));
        return withPending(table, rows.filter(x => !gone.has(x.id)));
      };
      const records = localRows('records', local.current.records, cloud[1]);
      const savedSets = localRows('saved_sets', local.current.savedSets, cloud[2]);
      const crates = localRows('crates', local.current.crates, cloud[3]);
      const gigs = localRows('gigs', local.current.gigs, cloud[5]);
      ['profiles', 'records', 'saved_sets', 'crates', 'workspace', 'gigs'].forEach((table, i) =>
        markSeen(table, Array.isArray(cloud[i]) ? cloud[i] : cloud[i] ? [cloud[i]] : []));

      // Merge local + cloud by id. Cloud wins on conflicts; local-only items
      // get uploaded so nothing is lost when a device signs in after another
      // device already populated the cloud.
      const mergeById = (local, cloud) => {
        const m = new Map();
        for (const x of local) m.set(x.id, x);
        for (const x of cloud) m.set(x.id, x); // cloud overwrites
        return Array.from(m.values());
      };
      const localOnly = (local, cloud) => {
        const cloudIds = new Set(cloud.map(x => x.id));
        return local.filter(x => !cloudIds.has(x.id));
      };

      const mergedRecords  = mergeById(records,   cloudRecords);
      const mergedSets     = mergeById(savedSets, cloudSets);
      const mergedCrates   = mergeById(crates,    cloudCrates);
      const mergedGigs     = mergeById(gigs,      cloudGigs);

      // One-time cleanup of pre-launch demo records. The fictional collection
      // in data/records.js (Ondalina, Kofi Mensah Quintet, …) used IDs r01–r12;
      // some early accounts have these stored in their cloud tables and they
      // re-merge on every hydration. Real Discogs imports use d{number} IDs
      // and manual records use longer/UUID-shaped ones, so the regex is safe.
      const SEED_ID = /^r\d{2}$/;
      const seedRecords = mergedRecords.filter(r => SEED_ID.test(r.id));
      let cleanedRecords = mergedRecords;
      let cleanedSets = mergedSets;
      let cleanedCrates = mergedCrates;
      let cleanedSet = set;
      if (seedRecords.length) {
        const seedIds = new Set(seedRecords.map(r => r.id));
        const isSeedTrackId = (tid) => seedIds.has(String(tid).split('-')[0]);
        cleanedRecords = mergedRecords.filter(r => !seedIds.has(r.id));
        cleanedSets = mergedSets.map(s => ({
          ...s, trackIds: (s.trackIds || []).filter(tid => !isSeedTrackId(tid)),
        }));
        cleanedCrates = mergedCrates.map(c => ({
          ...c, recordIds: (c.recordIds || []).filter(rid => !seedIds.has(rid)),
        }));
        cleanedSet = (set || []).filter(tid => !isSeedTrackId(tid));
        // Tear them out of the cloud too. Saved sets/crates that lost
        // entries will be re-upserted by the diff effect once state settles.
        seedRecords.forEach(r => window.Sync.deleteRecord(r.id));
      }

      // One-time migration: lift nested saved_sets.gigs[] into the new gigs
      // table as proper rows. Gated by profile.gigsMigratedAt so it runs once
      // per user (across devices). IDs are deterministic so even if it fires
      // twice somehow, upsert is idempotent — no duplicates.
      const baseProfile = window.migrateProfile(cloudProfile || profile);
      let gigsAfterMigration = mergedGigs;
      let profileAfterMigration = baseProfile;
      if (!baseProfile.gigsMigratedAt) {
        const existingGigIds = new Set(mergedGigs.map(g => g.id));
        const today = new Date().toISOString().slice(0, 10);
        const newGigs = [];
        for (const s of cleanedSets) {
          const nested = Array.isArray(s.gigs) ? s.gigs
            : (s.gig ? [s.gig] : []);
          nested.forEach((ng, i) => {
            const nestedId = ng.id || `${i}`;
            const id = `g_${s.id}_${nestedId}`;
            if (existingGigIds.has(id)) return;
            const playedAt = ng.playedAt || null;
            const status = playedAt && playedAt < today ? 'played' : 'upcoming';
            newGigs.push({
              id,
              playedAt,
              venue: ng.venue || '',
              location: '',
              setId: s.id,
              notes: ng.notes || '',
              status,
              is_public: false,
            });
          });
        }
        gigsAfterMigration = [...mergedGigs, ...newGigs];
        profileAfterMigration = { ...baseProfile, gigsMigratedAt: Date.now() };
      }

      // One-time energy reset. Discogs import used to seed every track with
      // energy: 5 which made the new EnergyMeter render as all-red for every
      // album. Wipe all track.energy values once per user so the meter
      // starts blank and lets the DJ rate fresh on the 1–5 scale.
      let recordsAfterEnergyReset = cleanedRecords;
      if (!profileAfterMigration.energyResetAt) {
        recordsAfterEnergyReset = cleanedRecords.map(r => ({
          ...r,
          tracks: (r.tracks || []).map(t => {
            if (t.energy == null) return t;
            const { energy, ...rest } = t;
            return rest;
          }),
        }));
        profileAfterMigration = {
          ...profileAfterMigration, energyResetAt: Date.now(),
        };
      }

      // Stamp the collection size onto the profile at hydration so the public
      // profile shows an accurate, per-DJ records count without waiting for a
      // later reactive pass. (Visitors can't read the records table, so this
      // denormalized count is the only number they can see.)
      profileAfterMigration = {
        ...profileAfterMigration,
        recordCount: recordsAfterEnergyReset.length,
      };

      // Prime refs so write-through doesn't re-upsert what we just merged.
      // Use the cleaned versions so the diff effect doesn't double-fire the
      // seed-record deletes we already issued above. For gigs we prime with
      // the pre-migration list so the diff effect upserts the freshly-lifted
      // gigs to the cloud (and the upsert of the profile sets the migration
      // flag, preventing re-runs).
      prevRecordsRef.current = cleanedRecords;
      prevSetsRef.current    = mergedSets;   // still merged: cleanedSets has new
      prevCratesRef.current  = mergedCrates; // object refs that should upsert
      prevGigsRef.current    = mergedGigs;   // before migration, so new ones upload
      prevProfileRef.current = cloudProfile; // the stamped profile is written back

      setProfile(profileAfterMigration);
      setRecords(recordsAfterEnergyReset);
      setSavedSets(cleanedSets);
      setCrates(cleanedCrates);
      setGigs(gigsAfterMigration);
      if (seedRecords.length) setSet(cleanedSet);
      if (cloudWorkspace) {
        applyWorkspace(cloudWorkspace);
      }

      // Push anything that only exists locally so the cloud catches up.
      // Guard with a short-lived localStorage lock so two tabs opened at the
      // same time don't both fire the same uploads. The first tab to land
      // here grabs the lock; any other tab sees the fresh lock and skips
      // (its writes will reach the cloud through write-through anyway, but
      // the bulk localOnly upload happens once across all open tabs).
      const HYDRATE_LOCK_KEY = `cs-hydrate-lock-${user.id}`;
      const HYDRATE_TTL_MS = 15000;
      const lockRaw = localStorage.getItem(HYDRATE_LOCK_KEY);
      const lockFresh = lockRaw && (Date.now() - Number(lockRaw)) < HYDRATE_TTL_MS;
      if (!lockFresh) {
        localStorage.setItem(HYDRATE_LOCK_KEY, String(Date.now()));
        if (!cloudWorkspace) window.Sync.upsertWorkspace({ set, activeSetId, currentSetName });
        localOnly(records,   cloudRecords).forEach(r => window.Sync.upsertRecord(r));
        localOnly(savedSets, cloudSets).forEach(s => window.Sync.upsertSavedSet(s));
        localOnly(crates,    cloudCrates).forEach(c => window.Sync.upsertCrate(c));
        localOnly(gigs,      cloudGigs).forEach(g => window.Sync.upsertGig(g));
      }
      localStorage.setItem('cs-loaded', '1');
      setLoadFailed(false);
      setHydrated(true);
    })().catch((e) => {
      console.warn('[sync] load failed', e?.message || e);
      if (cancelled) return;
      setLoadFailed(true);
      retry = setTimeout(() => setLoadAttempt(n => n + 1), 15000);
    }).finally(release);
    const again = () => setLoadAttempt(n => n + 1);
    window.addEventListener('online', again);
    return () => { cancelled = true; clearTimeout(retry); window.removeEventListener('online', again); };
  }, [user?.id, loadAttempt]);

  // ── Changes from other tabs and devices ───────────────────────────────
  const cloudState = {
    records:    { rows: records,   set: setRecords,   prev: prevRecordsRef },
    saved_sets: { rows: savedSets, set: setSavedSets, prev: prevSetsRef },
    crates:     { rows: crates,    set: setCrates,    prev: prevCratesRef },
    gigs:       { rows: gigs,      set: setGigs,      prev: prevGigsRef },
  };
  const cloudStateRef = React.useRef(cloudState);
  cloudStateRef.current = cloudState;

  // changes: { id, base, row } — `row` is the new version, `base` the one it
  // replaces here. An edit made on top of `base` in the meantime is kept.
  const takeRows = (table, changes, gone = []) => {
    if (!changes.length && !gone.length) return;
    const { markClean } = window.Outbox;
    const { set: setRows, prev } = cloudStateRef.current[table];
    const removed = new Set(gone);
    if (gone.length) prev.current = prev.current.filter(x => !removed.has(x.id)); // already deleted online
    setRows(cur => {
      const byId = new Map(cur.filter(x => !removed.has(x.id)).map(x => [x.id, x]));
      for (const { id, base, row } of changes) {
        const now = byId.get(id);
        if (!now) { if (!base) byId.set(id, markClean(row)); continue; }
        const { trackSnapshot, ...edited } = now; // rebuilt on every save
        const { trackSnapshot: _, ...from } = base || now;
        const merged = mergeChanges(base || now, now, row);
        if (sameData(merged, now)) continue;
        byId.set(id, sameData(edited, from) ? markClean(row) : merged);
      }
      return [...byId.values()];
    });
  };
  const takeProfile = (base, row) => setProfile(now => {
    const next = window.migrateProfile(mergeChanges(base, now, row));
    if (sameData(next, now)) return now;
    return sameData(now, base) ? window.Outbox.markClean(next) : next;
  });
  const builderState = () => {
    const { set, activeSetId, currentSetName } = local.current;
    return { set, activeSetId, currentSetName };
  };

  // A save found changes from another device and kept both.
  React.useEffect(() => window.Outbox.onMerged(({ table, id, base, row }) => {
    if (table === 'profiles') takeProfile(base, row);
    else if (table === 'workspace') applyWorkspace(mergeChanges(base, builderState(), row));
    else takeRows(table, [{ id, base, row }]);
  }), []);

  // Pick up what changed elsewhere: when another tab saves, when the app comes
  // back to the front or online, and now and then while it's open.
  React.useEffect(() => {
    if (!hydrated || !user) return;
    const { Outbox, Sync } = window;
    let stopped = false, busy = null, lastAll = Date.now();
    const pull = async (table) => {
      const { pendingOp, markSeen, seenRows } = Outbox;
      if (table === 'profiles' || table === 'workspace') {
        const cloud = await (table === 'profiles' ? Sync.fetchProfile() : Sync.fetchWorkspace());
        const stamp = Date.parse(cloud?.updated_at) || 0;
        if (stopped || !cloud || (stamp && seenRows()[`${table}:`] === stamp)) return;
        const row = Outbox.withPendingRow(table, cloud.data);
        if (table === 'profiles') takeProfile(local.current.profile, row);
        else applyWorkspace(row);
        markSeen(table, [cloud]);
        return;
      }
      const have = new Map(cloudStateRef.current[table].rows.map(x => [x.id, x]));
      const { rows, gone } = await Sync.fetchChanges(table, [...have.keys()]);
      if (stopped) return;
      const changes = [];
      for (const { id, data } of rows) {
        const op = pendingOp(table, id);
        if (op?.remove) continue;
        changes.push({ id, base: op ? op.data : have.get(id),
          row: op ? mergeChanges(op.base, op.data, data) : data });
      }
      takeRows(table, changes, gone);
      markSeen(table, [...rows, ...gone.map(id => ({ id, gone: true }))]);
    };
    const refresh = async (tables) => {
      while (busy) await busy;
      if (stopped) return;
      const release = Outbox.hold();
      busy = (async () => {
        await Outbox.settled();
        for (const table of tables) if (!stopped) await pull(table);
      })().catch(e => console.warn('[sync] refresh failed', e?.message || e)) // keep what we have
        .finally(() => { busy = null; release(); });
      await busy;
    };
    const everything = (minGap) => {
      if (document.visibilityState !== 'visible' || Date.now() - lastAll < minGap) return;
      lastAll = Date.now();
      refresh(['records', 'saved_sets', 'crates', 'gigs', 'workspace', 'profiles']);
    };
    const onBack = () => everything(5000);
    const timer = setInterval(() => everything(60000), 120000);
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('online', onBack);
    const TABLES = { records: 'records', savedSets: 'saved_sets', crates: 'crates', gigs: 'gigs',
      workspace: 'workspace', profile: 'profiles' }; // 'follows' is handled by useFollowData
    const stopPeers = Sync.onPeerChange(scope => { if (TABLES[scope]) refresh([TABLES[scope]]); });
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('online', onBack);
      stopPeers();
    };
  }, [hydrated, user?.id]);

  // ── Backups ───────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!hydrated || !records.length) return;
    window.Backups.daily(local.current).catch(e => console.warn('[backup] not made', e?.message || e));
  }, [hydrated, !records.length]);

  const restoreBackup = (copy) => {
    const now = new Map(local.current.records.map(r => [r.id, r]));
    // Sets made since then follow their tracks to where the old tracklist had them.
    for (const r of copy.records) {
      const current = now.get(r.id);
      if (current) moveTracks(r.id, matchTracks(current.tracks || [], r.tracks));
    }
    const putBack = (rows) => (cur) => {
      const old = new Map(rows.map(x => [x.id, x]));
      return [...cur.map(x => old.get(x.id) || x), ...rows.filter(x => !cur.some(y => y.id === x.id))];
    };
    setRecords(putBack(copy.records));
    setSavedSets(putBack(copy.savedSets));
    setCrates(putBack(copy.crates));
    setGigs(putBack(copy.gigs));
  };

  // Write-through: profile. Waits for the cloud copy when this device has no
  // saved one, so an empty starter profile can't replace the real one.
  React.useEffect(() => {
    if (prevProfileRef.current === profile) return;
    if (!hydrated && !hadLocalCopy) return;
    const before = prevProfileRef.current;
    prevProfileRef.current = profile;
    if (!window.Outbox.isClean(profile)) window.Sync.upsertProfile(profile, before);
  }, [profile, hydrated]);

  // Denormalize the collection size onto the profile so the PUBLIC profile
  // can show a records count — visitors can't read the records table (RLS is
  // user-scoped), so the count has to live on the publicly-readable profile
  // row. Updating profile.recordCount triggers the write-through above.
  React.useEffect(() => {
    if (!hydrated) return;
    if (profile.recordCount !== records.length) {
      setProfile(p => ({ ...p, recordCount: records.length }));
    }
  }, [records.length, hydrated]);

  // Write-through: records (diff upsert/delete)
  React.useEffect(() => {
    const prev = prevRecordsRef.current || [];
    window.diffArraySync({
      prev, curr: records,
      getId: (r) => r.id,
      onUpsert: (r, before) => window.Sync.upsertRecord(r, before),
      onDelete: (id) => window.Sync.deleteRecord(id),
    });
    prevRecordsRef.current = records;
  }, [records, hydrated]);

  // Build a denormalized snapshot of the tracks in a saved set, so public
  // viewers (who don't have window.RECORDS loaded in their browser) can still
  // render the track list with title / artist / BPM / key. Generated at
  // upsert time using the owner's local records — accurate as of the moment
  // they last edited the set.
  const buildSetSnapshot = React.useCallback((trackIds) => {
    return (trackIds || []).map(tid => {
      const p = window.parseTrackId ? window.parseTrackId(tid) : null;
      if (!p) return { tid };
      return {
        tid,
        title: p.track.title || '',
        artist: p.record.artist || '',
        bpm: p.track.bpm ?? null,
        key: p.track.key ?? null,
        len: p.track.len || null,
        n: p.track.n || null,
        recordTitle: p.record.title || '',
        cover: p.record.cover ? {
          hue: p.record.cover.hue,
          shape: p.record.cover.shape,
          image: p.record.cover.image || null,
        } : null,
      };
    });
  }, []);

  // Write-through: saved sets. Each upsert regenerates trackSnapshot so the
  // public-route view stays current with the owner's collection.
  React.useEffect(() => {
    const prev = prevSetsRef.current || [];
    window.diffArraySync({
      prev, curr: savedSets,
      getId: (s) => s.id,
      onUpsert: (s, before) => {
        const snap = buildSetSnapshot(s.trackIds);
        window.Sync.upsertSavedSet({ ...s, trackSnapshot: snap }, before);
      },
      onDelete: (id) => window.Sync.deleteSavedSet(id),
    });
    prevSetsRef.current = savedSets;
  }, [savedSets, hydrated, buildSetSnapshot]);

  // One-shot snapshot upgrade: any pre-existing set without a trackSnapshot
  // gets one as soon as records are loaded post-hydration. Triggers a single
  // re-upsert per such set; subsequent runs are no-ops.
  const setsSnapshotMigratedRef = React.useRef(false);
  React.useEffect(() => {
    if (!hydrated || records.length === 0) return;
    if (setsSnapshotMigratedRef.current) return;
    setsSnapshotMigratedRef.current = true;
    setSavedSets(ss => {
      let changed = false;
      const next = ss.map(s => {
        if (Array.isArray(s.trackSnapshot)) return s;
        if (!s.trackIds || s.trackIds.length === 0) return s;
        const snap = buildSetSnapshot(s.trackIds);
        if (snap.length === 0) return s;
        changed = true;
        return { ...s, trackSnapshot: snap };
      });
      return changed ? next : ss;
    });
  }, [hydrated, records.length, buildSetSnapshot]);

  // Write-through: crates
  React.useEffect(() => {
    const prev = prevCratesRef.current || [];
    window.diffArraySync({
      prev, curr: crates,
      getId: (c) => c.id,
      onUpsert: (c, before) => window.Sync.upsertCrate(c, before),
      onDelete: (id) => window.Sync.deleteCrate(id),
    });
    prevCratesRef.current = crates;
  }, [crates, hydrated]);

  // Write-through: gigs
  React.useEffect(() => {
    const prev = prevGigsRef.current || [];
    window.diffArraySync({
      prev, curr: gigs,
      getId: (g) => g.id,
      onUpsert: (g, before) => window.Sync.upsertGig(g, before),
      onDelete: (id) => window.Sync.deleteGig(id),
    });
    prevGigsRef.current = gigs;
  }, [gigs, hydrated]);

  // Write-through: workspace (current builder + active set + name)
  React.useEffect(() => {
    const now = JSON.stringify([set, activeSetId, currentSetName]);
    if (prevWorkspaceRef.current === now) return;
    if (!hydrated && !hadLocalCopy) return;
    const [oldSet, oldId, oldName] = JSON.parse(prevWorkspaceRef.current);
    prevWorkspaceRef.current = now;
    window.Sync.upsertWorkspace({ set, activeSetId, currentSetName },
      { set: oldSet, activeSetId: oldId, currentSetName: oldName });
  }, [set, activeSetId, currentSetName, hydrated]);

  // Auto-analyze: quietly fill BPM/key for any track that's missing them.
  // Runs in background, throttled, marks tracks as `bpmTried` so we never retry the same miss.
  const autoAnalyzeRunning = React.useRef(false);
  React.useEffect(() => {
    if (!hydrated || autoAnalyzeRunning.current) return;
    const targets = [];
    for (const r of records) {
      for (let i = 0; i < r.tracks.length; i++) {
        const t = r.tracks[i];
        const missing = t.bpm == null || t.key == null || t.key === '';
        if (missing && !t.bpmTried) {
          targets.push({ rid: r.id, idx: i, artist: r.artist, title: t.title || r.title });
        }
      }
    }
    if (targets.length === 0) return;

    autoAnalyzeRunning.current = true;
    let cancelled = false;
    (async () => {
      const results = {};
      for (const t of targets) {
        if (cancelled) break;
        try {
          const r = await window.lookupGetSongBpm(t.artist, t.title);
          (results[t.rid] ||= []).push({ trackIndex: t.idx, ...(r || {}) });
        } catch {
          (results[t.rid] ||= []).push({ trackIndex: t.idx });
        }
        // Respect MusicBrainz 1 req/sec limit (edge function's first hop).
        // 1.1s gives us a small safety margin for cold-start latency.
        await new Promise(res => setTimeout(res, 1100));
      }
      if (cancelled) return;
      setRecords(cur => cur.map(rec => {
        const ups = results[rec.id];
        if (!ups?.length) return rec;
        const tracks = rec.tracks.map((t, i) => {
          const u = ups.find(x => x.trackIndex === i);
          if (!u) return t;
          return {
            ...t,
            bpm: u.bpm ?? t.bpm,
            key: u.key ?? t.key,
            // Same backfill rule as applyAnalysis — don't clobber a real len.
            len: (u.len && isEmptyLen(t.len)) ? u.len : t.len,
            bpmTried: true,
          };
        });
        const bpms = tracks.map(t => t.bpm).filter(b => b != null);
        const avgBpm = bpms.length ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : rec.bpm;
        const firstKey = tracks.find(t => t.key)?.key || rec.key;
        return { ...rec, tracks, bpm: rec.bpm ?? avgBpm, key: rec.key || firstKey };
      }));
      autoAnalyzeRunning.current = false;
    })();
    return () => { cancelled = true; autoAnalyzeRunning.current = false; };
  }, [records, hydrated]);

  // Preview-sourced duration backfill. iTunes previews fire a cs-track-duration
  // event with { trackId: "r12-3", durationMs } whenever a fresh match lands.
  // We translate that into a len update, matching applyAnalysis's rule: only
  // fill when the current slot is empty (so user-entered durations win).
  React.useEffect(() => {
    if (!hydrated) return;
    const onDuration = (e) => {
      const detail = e.detail || {};
      const trackId = detail.trackId;
      const durationMs = detail.durationMs;
      if (!trackId || !Number.isFinite(durationMs) || durationMs <= 0) return;
      const parts = String(trackId).split('-');
      const trackIndex = Number(parts.pop());
      const recordId = parts.join('-');
      if (!recordId || !Number.isFinite(trackIndex)) return;
      const len = window.formatLenMs ? window.formatLenMs(durationMs) : null;
      if (!len) return;
      setRecords(cur => cur.map(r => {
        if (r.id !== recordId) return r;
        const t = r.tracks[trackIndex];
        if (!t || !isEmptyLen(t.len)) return r; // don't clobber a real value
        const tracks = r.tracks.map((tr, i) =>
          i === trackIndex ? { ...tr, len } : tr);
        return { ...r, tracks };
      }));
    };
    window.addEventListener('cs-track-duration', onDuration);
    return () => window.removeEventListener('cs-track-duration', onDuration);
  }, [hydrated]);

  const isTrackInSet = (tid) => set.includes(tid);
  // Record has "some" track in set
  const recordInSet = (rid) => {
    const rec = records.find(r => r.id === rid);
    if (!rec) return false;
    return rec.tracks.some((_, i) => set.includes(`${rid}-${i}`));
  };
  // Toggle single track
  const toggleTrack = (record, trackIdx) => {
    const tid = `${record.id}-${trackIdx}`;
    setSet(s => s.includes(tid) ? s.filter(x => x !== tid) : [...s, tid]);
  };
  // Toggle all tracks of a record (used by grid/list record-level + button, and "add all" in detail)
  const toggleAllTracks = (record) => {
    const allIds = record.tracks.map((_, i) => `${record.id}-${i}`);
    const allIn = allIds.every(tid => set.includes(tid));
    if (allIn) setSet(s => s.filter(x => !allIds.includes(x)));
    else setSet(s => [...s, ...allIds.filter(tid => !s.includes(tid))]);
  };
  // Swipe right from set builder = open record (so user picks tracks)
  const openRecord = (record) => setSelected(record);
  const removeFromSet = (tid) => setSet(s => s.filter(x => x !== tid));
  const reorder = (from, to) => setSet(s => {
    const next = [...s]; const [m] = next.splice(from, 1); next.splice(to, 0, m); return next;
  });

  const filtered = applyFilters(records, {
    search, genre: genreFilter,
    key: advFilters.key, bpmMin: advFilters.bpmMin, bpmMax: advFilters.bpmMax,
    yearMin: advFilters.yearMin, yearMax: advFilters.yearMax,
    onlyInSet: advFilters.onlyInSet, noBpm: advFilters.noBpm, style: advFilters.style, set,
  });
  const availableGenres = ['All', ...new Set(records.map(r => r.genre).filter(Boolean))].sort();
  const [sortBy, setSortBy] = React.useState(() => localStorage.getItem('cs-sort') || 'recent');
  React.useEffect(() => { localStorage.setItem('cs-sort', sortBy); }, [sortBy]);
  const sortedFiltered = sortRecords(filtered, sortBy);

  const discogsSync = window.useDiscogsSync({ records, ready: hydrated, onImport: handleDiscogsImport });
  const pageRef = React.useRef(null);
  // Kept here so it goes on while the user looks at other pages.
  const discogsInfo = window.useDiscogsInfo({ records, onInfo: (found) =>
    setRecords(cur => cur.map(r => found.has(r.id) ? { ...r, ...found.get(r.id) } : r)) });

  // Shared by the phone and desktop layouts.
  const backup = <BackupPanel data={{ records, savedSets, crates, gigs }} onRestore={restoreBackup} />;
  const recordModals = (
    <>
      <DiscogsImportModal open={importOpen}
        existingRecords={records}
        onClose={() => setImportOpen(false)}
        onImport={handleDiscogsImport} />

      <RecordFormModal open={formOpen} initial={editing}
        onClose={() => setFormOpen(false)}
        onSave={saveRecord} onDelete={deleteRecord} />
    </>
  );

  const setTheme = (theme) => setTweaks({ ...tweaks, theme });

  if (isPhone) {
    return (
      <div className={`app ${tweaks.theme}`} style={{
        height: '100dvh', width: '100vw', overflow: 'hidden',
        background: 'var(--bg)', color: 'var(--fg)',
      }}>
        <MobileApp records={records} set={set} crates={crates} savedSets={savedSets}
          gigs={gigs}
          currentSetName={currentSetName}
          onSaveSet={saveCurrentSet} onCreateSet={createEmptySet}
          onRenameSet={renameSavedSet} onDeleteSet={deleteSavedSet}
          onChangeSetTracks={updateSavedSetTracks} onPackSet={updateSavedSetPacked} onToggleMix={toggleMix}
          onAddGig={addGig} onUpdateGig={updateGig} onDeleteGig={deleteGig}
          profile={profile} setProfile={setProfile}
          user={user} onSignOut={onSignOut}
          discogsSync={discogsSync}
          syncNotice={<SyncNotice offline={loadFailed} onRetry={() => setLoadAttempt(n => n + 1)}
            style={{ margin: '0 18px 10px', flexShrink: 0 }} />}
          onOpenImport={() => setImportOpen(true)}
          onAddRecord={openNewRecord}
          onRenameCrate={renameCrate} onDeleteCrate={deleteCrate}
          onSetTrackBpm={setTrackBpm}
          backup={backup}
          recordActions={{
            crates, onEdit: openEditRecord,
            onRefreshDiscogs: refreshDiscogsRecord, onRefreshAlbumBpms: refreshAlbumBpms,
            onRateRecord: rateRecord, onSetTrackEnergy: setTrackEnergy, onSetTrackNote: setTrackNote, onToggleFavorite: toggleFavorite,
            onAddToCrate: addToCrate, onRemoveFromCrate: removeFromCrate, onNewCrate: newCrate,
          }}
          darkMode={tweaks.theme === 'dark'} setTheme={setTheme} accent={ACCENTS[tweaks.accent] || tweaks.accent} />
        {recordModals}
      </div>
    );
  }

  return (
    <div className={`app ${tweaks.theme}`} style={{
      display: 'grid',
      gridTemplateColumns: '220px 1fr',
      height: '100vh', overflow: 'hidden',
      background: 'var(--bg)', color: 'var(--fg)',
      transition: 'grid-template-columns 0.3s cubic-bezier(0.2, 0, 0.2, 1)',
    }}>
      <SyncNotice offline={loadFailed} onRetry={() => setLoadAttempt(n => n + 1)}
        style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 150, width: 380 }} />
      {/* Sidebar */}
      <Sidebar theme={tweaks.theme} setTheme={setTheme} view={view} setView={setView} set={set} records={records} gigs={gigs}
        onOpenImport={() => setImportOpen(true)}
        onFindDjs={() => setFindDjsOpen(true)}
        onAddRecord={openNewRecord}
        onAnalyze={() => setAnalyzeOpen(true)}
        crates={crates} activeCrateId={activeCrateId} setActiveCrateId={setActiveCrateId}
        onNewCrate={newCrate} onDeleteCrate={deleteCrate}
        savedSets={savedSets} activeSetId={activeSetId} viewingSetId={viewingSetId}
        onSaveSet={saveCurrentSet} onOpenSet={openSavedSet} onDeleteSet={deleteSavedSet}
        profile={profile} user={user} onSignOut={onSignOut} />

      {/* Main */}
      <div style={{ position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <TopBar view={view} setView={setView}
          search={search} setSearch={setSearch}
          viewStyle={viewStyle} setViewStyle={setViewStyle}
          genreFilter={genreFilter} setGenreFilter={setGenreFilter}
          availableGenres={availableGenres}
          advFilters={advFilters} setAdvFilters={setAdvFilters}
          records={records}
          count={filtered.length} total={records.length}
          sortBy={sortBy} setSortBy={setSortBy}
          activeCrateName={view === 'crates' && activeCrateId
            ? crates.find(c => c.id === activeCrateId)?.name : null}
          viewingSetId={viewingSetId} savedSetCount={savedSets.length}
          density={tweaks.density} setDensity={d => setTweaks({ ...tweaks, density: d })} />

        {view === 'collection' && viewStyle === 'dig' && records.length > 0 && (
          <MobileDig records={sortedFiltered} onOpen={setSelected} />
        )}
        <div ref={pageRef} style={{ flex: 1, overflowY: 'auto', padding: '24px 32px 80px',
          display: view === 'collection' && viewStyle === 'dig' && records.length > 0 ? 'none' : 'block' }}>
          {view === 'collection' && (
            records.length === 0 ? (
              <EmptyCollection onAddRecord={openNewRecord}
                onOpenImport={() => setImportOpen(true)} />
            ) : (
              <>
                {viewStyle === 'dig' ? null : viewStyle === 'list' ? (
                  <CollectionList records={sortedFiltered} onSelect={setSelected}
                    onAddToSet={toggleAllTracks} inSet={recordInSet} density={tweaks.density}
                    showOverlays={tweaks.showOverlays} />
                ) : (
                  /* grid + legacy 'stack' both render as the grid now. */
                  <CollectionGrid records={sortedFiltered} onSelect={setSelected}
                    onAddToSet={toggleAllTracks} inSet={recordInSet} density={tweaks.density}
                    showOverlays={tweaks.showOverlays} />
                )}
              </>
            )
          )}
          {view === 'set' && (
            <SetBuilder set={set} records={records} crates={crates}
              onRemove={removeFromSet} onReorder={reorder}
              onClear={() => setSet([])}
              onSwipe={openRecord}
              onAddTrack={toggleTrack}
              onSaveSet={saveCurrentSet}
              setName={currentSetName} onSetNameChange={setCurrentSetName}
              activeSetName={savedSets.find(s => s.id === activeSetId)?.name}
              onLaunchGig={() => setGigMode(true)}
              timelineView={timelineView} onToggleTimeline={() => setTimelineView(v => !v)}
              swipeIndex={swipeIndex} setSwipeIndex={setSwipeIndex} />
          )}
          {view === 'dashboard' && (
            <Dashboard records={records} savedSets={savedSets} info={discogsInfo} onOpenRecord={setSelected}
              onShow={({ search = '', genre = 'All', ...filters }) => {
                setSearch(search);
                setGenreFilter(genre);
                setAdvFilters({ ...NO_FILTERS, ...filters });
                setView('collection');
                pageRef.current.scrollTop = 0;
              }} />
          )}
          {view === 'calendar' && (
            <CalendarView gigs={gigs} savedSets={savedSets}
              onAddGig={addGig} onUpdateGig={updateGig} onDeleteGig={deleteGig} />
          )}
          {view === 'profile' && (
            <ProfilePage crates={crates} profile={profile} setProfile={setProfile}
              records={records} savedSets={savedSets} gigs={gigs}
              user={user} onSignOut={onSignOut}
              onRetryBpmAnalysis={() => {
                // Clear the bpmTried flag so the background auto-analyzer
                // will re-run through every track missing BPM or key.
                setRecords(cur => cur.map(r => ({
                  ...r,
                  tracks: r.tracks.map(t => {
                    const missing = t.bpm == null || !t.key;
                    return missing ? { ...t, bpmTried: false } : t;
                  }),
                })));
                autoAnalyzeRunning.current = false;
              }} />
          )}
          {view === 'profile' && (
            <div style={{ maxWidth: 920, margin: '0 auto 32px' }}><div style={{ maxWidth: 420 }}>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: -0.4 }}>Backup</div>
              <div style={{ fontSize: 14, color: 'var(--dim)', margin: '4px 0 16px' }}>
                Your records, sets, crates and gigs.
              </div>
              {backup}
            </div></div>
          )}
          {view === 'crates' && (
            <CratesPage crates={crates} records={records}
              activeCrateId={activeCrateId} setActiveCrateId={setActiveCrateId}
              onSelect={setSelected}
              onDeleteCrate={deleteCrate}
              onRenameCrate={renameCrate}
              onRemoveFromCrate={removeFromCrate}
              onNewCrate={newCrate}
              onAddToSet={toggleAllTracks} inSet={recordInSet}
              density={tweaks.density} showOverlays={tweaks.showOverlays}
              sortBy={sortBy}
              search={search}
              viewStyle={viewStyle} setViewStyle={setViewStyle}
              advFilters={advFilters} set={set}
              onBrowseCollection={() => setView('collection')} />
          )}
          {view === 'sets' && !viewingSetId && (
            <SavedSetsHub savedSets={savedSets} activeSetId={activeSetId}
              onOpen={openSavedSet}
              onDelete={deleteSavedSet}
              onTogglePublic={toggleSavedSetPublic}
              onCreateEmpty={(name) => {
                const id = createEmptySet(name);
                if (id) openSavedSet(id);
              }}
              onNewSet={() => setView('set')} />
          )}
          {view === 'sets' && viewingSetId && (
            <SavedSetPage savedSet={savedSets.find(s => s.id === viewingSetId)}
              records={records}
              onBack={() => setViewingSetId(null)}
              onRename={renameSavedSet}
              onUpdateTracks={updateSavedSetTracks}
              onUpdateGigs={updateSavedSetGigs}
              onTogglePublic={toggleSavedSetPublic}
              onDelete={deleteSavedSet}
              onLoadToBuilder={loadIntoBuilder}
              onLaunchGig={(resolved) => { setGigResolved(resolved); setGigMode(true); }} />
          )}
        </div>

        {selected && (() => {
          // Walk the currently-visible list so prev/next mirror what the user
          // sees in the grid:
          //   • Inside a crate → walk the same filtered + sorted slice that
          //     CratesPage renders, so prev/next respects the active search
          //     box, advanced filters, and sort selection.
          //   • In the collection view → walk sortedFiltered.
          //   • Anything else → fall back to the unfiltered records.
          let visible;
          if (view === 'crates' && activeCrateId) {
            const crate = crates.find(c => c.id === activeCrateId);
            let crateRecs = crate
              ? crate.recordIds.map(id => records.find(r => r.id === id)).filter(Boolean)
              : [];
            if (crateRecs.length && window.applyFilters) {
              crateRecs = window.applyFilters(crateRecs, {
                search: search || '',
                genre: 'All',
                key: advFilters?.key || 'All',
                bpmMin: advFilters?.bpmMin ?? null,
                bpmMax: advFilters?.bpmMax ?? null,
                yearMin: advFilters?.yearMin ?? null,
                yearMax: advFilters?.yearMax ?? null,
                onlyInSet: advFilters?.onlyInSet ?? false, noBpm: advFilters?.noBpm,
                set: set || [],
              });
            }
            if (crateRecs.length && window.sortRecords) {
              crateRecs = window.sortRecords(crateRecs, sortBy);
            }
            visible = crateRecs.some(r => r.id === selected.id) ? crateRecs : records;
          } else if (sortedFiltered.some(r => r.id === selected.id)) {
            visible = sortedFiltered;
          } else {
            visible = records;
          }
          const idx = visible.findIndex(r => r.id === selected.id);
          const prev = idx > 0 ? visible[idx - 1] : null;
          const next = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
          return (
            <RecordDetail record={selected} onClose={() => setSelected(null)}
              onPrev={prev ? () => setSelected(prev) : null}
              onNext={next ? () => setSelected(next) : null}
              positionLabel={idx >= 0 ? `${idx + 1} / ${visible.length}` : null}
              onAddTrack={toggleTrack} isTrackInSet={isTrackInSet}
              onAddAllTracks={toggleAllTracks} allRecords={records}
              onEdit={() => openEditRecord(selected)}
              crates={crates} onAddToCrate={addToCrate} onRemoveFromCrate={removeFromCrate}
              onNewCrate={newCrate}
              savedSets={savedSets}
              onToggleTrackInSavedSet={toggleTrackInSavedSet}
              onCreateSetWithTrack={createSetWithTrack}
              onRateTrack={rateTrack}
              onRateRecord={rateRecord}
              onSetTrackEnergy={setTrackEnergy}
              onRefreshTrackBpm={refreshTrackBpm}
              onRefreshDiscogs={refreshDiscogsRecord}
              onRefreshAlbumBpms={refreshAlbumBpms} />
          );
        })()}
      </div>

      {recordModals}

      <AnalyzeModal open={analyzeOpen} records={records}
        onClose={() => setAnalyzeOpen(false)}
        onApply={applyAnalysis} />

      {findDjsOpen && (
        <UserSearchModal viewerId={user?.id}
          onClose={() => setFindDjsOpen(false)} />
      )}

      {gigMode && (() => {
        const resolved = gigResolved || set.map(tid => {
          const p = window.parseTrackId(tid);
          return p ? { tid, ...p } : null;
        }).filter(Boolean);
        return <GigMode resolved={resolved}
          records={records} setTrackIds={set}
          onAddTrack={toggleTrack}
          theme={tweaks.theme} accent={ACCENTS[tweaks.accent] || tweaks.accent}
          onClose={() => { setGigMode(false); setGigResolved(null); }} />;
      })()}
    </div>
  );
}

function Sidebar({ theme, setTheme, view, setView, set, records, gigs, onOpenImport, onAddRecord, onAnalyze, onFindDjs, crates, activeCrateId, setActiveCrateId, onNewCrate, onDeleteCrate, savedSets, activeSetId, viewingSetId, onSaveSet, onOpenSet, onDeleteSet, profile, user, onSignOut }) {
  const stats = {
    total: records.length,
    genres: new Set(records.map(r => r.genre)).size,
    value: records.reduce((s, r) => s + r.value, 0),
  };

  return (
    <aside style={{
      background: 'var(--sidebar-bg)',
      padding: '20px 16px', display: 'flex', flexDirection: 'column',
      overflowY: 'auto', overflowX: 'hidden', height: '100vh',
      scrollbarWidth: 'thin',
    }}>
      {/* Wordmark — the brand-logo class flips luminance in dark/warm themes
          while keeping STUDIO orange (see index.html). <picture> serves WebP
          where supported (60% smaller) and falls back to PNG elsewhere.
          The "For vinyl DJs · v4.0 Beta" tagline used to live under this
          logo; user moved it down to the attribution footer so it doesn't
          compete with the brand mark. */}
      <div style={{ marginBottom: 18 }}>
        <picture>
          <source srcSet="kollectorlogo.webp?v=4" type="image/webp" />
          <img src="kollectorlogo.png?v=4" alt="Kollector Studio"
            className="brand-logo"
            style={{ maxWidth: 120, width: '70%', height: 'auto', display: 'block' }} />
        </picture>
      </div>
      {/* end wordmark */}

      {/* Profile chip — click to open profile page (includes sign out) */}
      <button onClick={() => setView('profile')} style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 10px', borderRadius: 12, marginBottom: 20,
        background: view === 'profile' ? 'var(--panel)' : 'var(--soft)', border: 'none',
        color: 'var(--fg)', fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left',
        minWidth: 0,
      }}>
        <ProfileAvatar profile={profile} size={34} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {profile.djName || profile.name || 'Set up profile'}
          </div>
          <div style={{
            fontFamily: 'inherit', fontSize: 11,
            color: 'var(--dim)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{user?.email || 'Edit your profile'}</div>
        </div>
      </button>

      <div style={{
        fontFamily: 'inherit', fontSize: 11,
        color: 'var(--dim)', marginBottom: 8, padding: '0 6px',
      }}>Workspace</div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 20 }}>
        <NavItem icon={Icon.Dig} label="Kollection"
          active={view === 'collection'} onClick={() => setView('collection')}
          badge={records.length} />
        <NavItem icon={Icon.Heart} label="Krates"
          active={view === 'crates'} onClick={() => { setActiveCrateId(null); setView('crates'); }}
          badge={crates.length > 0 ? crates.length : null} />
        <NavItem icon={Icon.Stack} label="Sets"
          active={view === 'sets'} onClick={() => { onOpenSet && onOpenSet(null); setView('sets'); }}
          badge={savedSets.length > 0 ? savedSets.length : null} />
        <NavItem icon={Icon.Deck} label="Set Builder"
          active={view === 'set'} onClick={() => setView('set')}
          badge={set.length > 0 ? set.length : null} accent={set.length > 0} />
        <NavItem icon={Icon.Calendar} label="Kalendar"
          active={view === 'calendar'} onClick={() => setView('calendar')}
          badge={gigs.length > 0 ? gigs.length : null} />
        <NavItem icon={Icon.Grid} label="Dashboard"
          active={view === 'dashboard'} onClick={() => setView('dashboard')} />
        {onFindDjs && (
          <NavItem icon={Icon.User} label="Find DJs"
            active={false} onClick={onFindDjs} />
        )}
      </nav>

      <div style={{ flex: 1 }} />

      {/* Add / Import buttons */}
      <button onClick={onAddRecord} style={{
        marginBottom: 6, padding: '10px 12px',
        background: 'var(--accent)', color: 'var(--on-accent)',
        border: 'none', borderRadius: 10,
        cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
        display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
      }}>
        {Icon.Plus}
        <span style={{ flex: 1 }}>Add record</span>
      </button>
      <button onClick={onOpenImport} style={{
        marginBottom: 10, padding: '10px 12px',
        background: 'var(--soft)', color: 'var(--fg)',
        border: 'none', borderRadius: 10,
        cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 500,
        display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--border)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--soft)'; }}>
        {Icon.Discogs}
        <span style={{ flex: 1 }}>Import from Discogs</span>
      </button>

      <div style={{ fontSize: 12, color: 'var(--dim)', padding: '0 0 0 6px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {stats.total} records · {stats.genres} genres
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
          title={theme === 'dark' ? 'Switch to light' : 'Switch to dark'} style={{
            width: 32, height: 32, padding: 0, border: 'none', borderRadius: 10, cursor: 'pointer',
            background: 'transparent', color: 'var(--fg)', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--soft)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          {theme === 'dark' ? Icon.Sun : Icon.Moon}
        </button>
      </div>

      {/* API status */}
      <div style={{ margin: '6px 6px 0', display: 'flex', gap: 14 }}>
        <ApiStatus label="Discogs" ok />
        <ApiStatus label="Match BPM" ok />
      </div>

      {/* Attribution — AcousticBrainz / GetSongBPM for BPM/key, iTunes for previews */}
      <div style={{
        margin: '14px 6px 0',
        fontFamily: 'inherit', fontSize: 11,
        color: 'var(--dim)', lineHeight: 1.5,
      }}>
        Tempo &amp; key via{' '}
        <a href="https://acousticbrainz.org" target="_blank" rel="noreferrer"
          style={{ color: 'var(--accent)', textDecoration: 'none' }}>AcousticBrainz</a>
        {' '}&amp;{' '}
        <a href="https://getsongbpm.com" target="_blank" rel="noreferrer"
          style={{ color: 'var(--accent)', textDecoration: 'none' }}>GetSongBPM</a>
        {' '}· previews via iTunes
        <div style={{
          marginTop: 6,
        }}>For vinyl DJs · v4.0 Beta</div>
      </div>
    </aside>
  );
}

function NavItem({ icon, label, active, onClick, badge, muted, accent }) {
  return (
    <button onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '9px 10px', borderRadius: 10, border: 'none',
      background: active ? 'var(--panel)' : 'transparent',
      color: muted ? 'var(--dim)' : 'var(--fg)',
      cursor: 'pointer', width: '100%',
      fontFamily: 'inherit', fontSize: 14, fontWeight: active ? 600 : 500,
      textAlign: 'left', transition: 'all 0.1s',
    }}
    onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--hover)'; }}
    onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}>
      <span style={{ display: 'flex', color: active ? 'var(--accent)' : 'inherit' }}>{icon}</span>
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {badge != null && (
        <span style={{
          fontSize: 12, fontWeight: accent ? 600 : 500, fontVariantNumeric: 'tabular-nums',
          padding: accent ? '1px 7px' : 0, borderRadius: 999,
          background: accent ? 'var(--accent)' : 'transparent',
          color: accent ? 'var(--on-accent)' : 'var(--dim)',
        }}>{badge}</span>
      )}
    </button>
  );
}

function ApiStatus({ label, ok }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--dim)',
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: '50%',
        background: ok ? 'var(--match)' : 'oklch(0.65 0.2 20)',
      }} />
      {label}
    </div>
  );
}

// ─── Sort helper — shared by collection + crates ──────────────────────
function sortRecords(records, sortBy) {
  if (!sortBy || sortBy === 'recent') {
    // Newest at the top. Two cases handled in one pass:
    //   • Records with addedAt sort by timestamp desc and rank above
    //     legacy records (no timestamp) so a freshly-added entry always
    //     lands at the very top.
    //   • Legacy records without addedAt fall back to reverse-insertion-
    //     order so the most-recently-imported one still floats up.
    const indexed = records.map((r, i) => [r, i]);
    indexed.sort((a, b) => {
      const ta = a[0].addedAt || 0;
      const tb = b[0].addedAt || 0;
      if (ta && tb) return tb - ta;
      if (ta && !tb) return -1;
      if (tb && !ta) return 1;
      return b[1] - a[1]; // reverse insertion order
    });
    return indexed.map(p => p[0]);
  }
  const clone = [...records];
  const cmpStr = (a, b) => (a || '').localeCompare(b || '', undefined, { sensitivity: 'base' });
  const avgBpm = (r) => {
    const bs = (r.tracks || []).map(t => t.bpm).filter(b => b != null);
    return bs.length ? bs.reduce((s, x) => s + x, 0) / bs.length : (r.bpm ?? 0);
  };
  // Album stars first; older records may only have per-track ratings.
  const avgRating = (r) => {
    if (r.rating) return r.rating;
    const rs = (r.tracks || []).map(t => t.rating || 0);
    return rs.length ? rs.reduce((s, x) => s + x, 0) / rs.length : 0;
  };
  switch (sortBy) {
    case 'price':  clone.sort((a, b) => recordPrice(b) - recordPrice(a)); break;
    case 'title':  clone.sort((a, b) => cmpStr(a.title, b.title)); break;
    case 'artist': clone.sort((a, b) => cmpStr(a.artist, b.artist) || cmpStr(a.title, b.title)); break;
    case 'album':  clone.sort((a, b) => cmpStr(a.title, b.title)); break; // record title == album
    case 'bpm':    clone.sort((a, b) => avgBpm(a) - avgBpm(b)); break;
    case 'rating': clone.sort((a, b) => avgRating(b) - avgRating(a)); break;
    case 'year':   clone.sort((a, b) => (a.year || 0) - (b.year || 0)); break;
    default: break;
  }
  return clone;
}
Object.assign(window, { sortRecords });

// Small dropdown control
function SortDropdown({ sortBy, setSortBy }) {
  const [open, setOpen] = React.useState(false);
  const options = [
    { id: 'recent', label: 'Recently added' },
    { id: 'title',  label: 'Title (A–Z)' },
    { id: 'artist', label: 'Artist (A–Z)' },
    { id: 'album',  label: 'Album (A–Z)' },
    { id: 'bpm',    label: 'BPM (low → high)' },
    { id: 'rating', label: 'Rating (high → low)' },
    { id: 'year',   label: 'Year (old → new)' },
    { id: 'price',  label: 'Price (high → low)' },
  ];
  const current = options.find(o => o.id === sortBy) || options[0];
  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)} style={{
        display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px',
        borderRadius: 10, background: 'var(--soft)', border: 'none',
        color: 'var(--fg)', fontFamily: 'inherit', fontSize: 13, fontWeight: 500, cursor: 'pointer',
      }}>
        <span style={{ color: 'var(--dim)' }}>Sort</span>
        <span>{current.label}</span>
        <span style={{ display: 'flex', color: 'var(--dim)' }}>{Icon.Down}</span>
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{
            position: 'fixed', inset: 0, zIndex: 10,
          }} />
          <div style={{
            position: 'absolute', top: '100%', right: 0, marginTop: 4,
            background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 8,
            zIndex: 11, minWidth: 200, overflow: 'hidden',
            boxShadow: '0 12px 32px rgba(0,0,0,0.3)',
          }}>
            {options.map(o => (
              <button key={o.id} onClick={() => { setSortBy(o.id); setOpen(false); }} style={{
                width: '100%', padding: '9px 12px', textAlign: 'left',
                background: sortBy === o.id ? 'var(--hover)' : 'transparent',
                border: 'none', color: 'var(--fg)', fontFamily: 'inherit',
                fontSize: 12, fontWeight: sortBy === o.id ? 700 : 500, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <span style={{ width: 6, height: 6, borderRadius: 3,
                  background: sortBy === o.id ? 'var(--accent)' : 'transparent',
                  border: sortBy === o.id ? 'none' : '1px solid var(--border)' }} />
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const STYLES_SHOWN = 10;

function TopBar({ view, search, setSearch, viewStyle, setViewStyle, genreFilter, setGenreFilter, availableGenres, advFilters, setAdvFilters, records, count, total, sortBy, setSortBy, activeCrateName, viewingSetId, savedSetCount, density, setDensity }) {
  const showToolbar = view === 'collection' || (view === 'crates' && activeCrateName);
  // The styles within the chosen genre, or all of them, most common first.
  const [allStyles, setAllStyles] = React.useState(false);
  const styles = React.useMemo(() => collectionStyles(
    records.filter(r => genreFilter === 'All' || r.genre === genreFilter)), [records, genreFilter]);
  const moreStyles = styles.length > STYLES_SHOWN + 1; // no plus for a single one
  const shownStyles = !moreStyles || allStyles ? styles
    : styles.filter(([s], i) => i < STYLES_SHOWN || s === advFilters.style);
  return (
    <div style={{
      padding: '20px 32px 14px', borderBottom: '1px solid var(--border)',
      display: 'flex', flexDirection: 'column', gap: 14,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20 }}>
        <div>
          <div style={{
            fontFamily: 'inherit', fontSize: 12,
            color: 'var(--dim)', marginBottom: 4,
          }}>{
            view === 'collection' ? 'Your shelves' :
            view === 'crates' ? 'Curated groups' :
            view === 'set' ? 'Build a set' :
            view === 'sets' ? 'Saved sets' :
            view === 'calendar' ? 'Gigs & events' :
            view === 'dashboard' ? 'Collection health' : ''
          }</div>
          <h1 style={{
            margin: 0, fontSize: 42, fontWeight: 600, letterSpacing: -1, lineHeight: 1,
            // A crate keeps the name it was given
            textTransform: view === 'crates' && activeCrateName ? 'none' : 'uppercase',
          }}>
            {view === 'collection' && <>Kollection<span style={{ color: 'var(--accent)' }}>.</span></>}
            {view === 'crates' && (activeCrateName
              ? <>{activeCrateName}<span style={{ color: 'var(--accent)' }}>.</span></>
              : <>Krates<span style={{ color: 'var(--accent)' }}>.</span></>)}
            {view === 'set' && <>Set builder<span style={{ color: 'var(--accent)' }}>.</span></>}
            {view === 'sets' && <>Your sets<span style={{ color: 'var(--accent)' }}>.</span></>}
            {view === 'calendar' && <>Kalendar<span style={{ color: 'var(--accent)' }}>.</span></>}
            {view === 'dashboard' && <>Dashboard<span style={{ color: 'var(--accent)' }}>.</span></>}
          </h1>
        </div>
        <div style={{
          fontFamily: 'inherit', fontSize: 12, color: 'var(--dim)',
          textAlign: 'right',
        }}>
          {view === 'collection' && <>Showing <span style={{ color: 'var(--fg)', fontWeight: 700 }}>{count}</span> / {total}</>}
          {view === 'crates' && <>Organize records into named groups</>}
          {view === 'set' && <>Swipe right to add · swipe left to skip</>}
          {view === 'sets' && (viewingSetId ? <>Tap the back arrow to see all sets</> : <>{savedSetCount} saved · click to open</>)}
          {view === 'calendar' && <>Upcoming gigs and past sets</>}
          {view === 'dashboard' && <>Everything at a glance</>}
        </div>
      </div>

      {showToolbar && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {/* Search */}
            <div style={{
              flex: 1, display: 'flex', alignItems: 'center', gap: 8,
              height: 40, padding: '0 14px', borderRadius: 10, background: 'var(--soft)',
            }}>
              <span style={{ color: 'var(--dim)' }}>{Icon.Search}</span>
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search title, artist, label…"
                style={{
                  flex: 1, background: 'transparent', border: 'none', outline: 'none',
                  color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit',
                }} />
            </div>

            {/* Advanced filter popover */}
            <FilterPopover filters={advFilters} setFilters={setAdvFilters} records={records} />

            {/* Sort */}
            <SortDropdown sortBy={sortBy} setSortBy={setSortBy} />

            {/* View style — stack-by-genre dropped; Crates covers manual
                grouping better and the genre auto-grouping was rarely used. */}
            <div style={{ display: 'flex', gap: 2, background: 'var(--soft)', borderRadius: 10, padding: 4 }}>
              {[
                { id: 'grid', label: 'Grid', icon: Icon.Grid },
                { id: 'list', label: 'List', icon: Icon.List },
                { id: 'dig', label: 'Dig', icon: Icon.Stack },
              ].map(v => (
                <button key={v.id} onClick={() => setViewStyle(v.id)} title={v.label} aria-label={v.label}
                  aria-pressed={viewStyle === v.id} style={{
                  width: 34, height: 32, border: 'none', borderRadius: 7,
                  background: viewStyle === v.id ? 'var(--panel)' : 'transparent',
                  color: viewStyle === v.id ? 'var(--fg)' : 'var(--dim)',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>{v.icon}</button>
              ))}
            </div>
          </div>

          {/* Genres, then styles. Not in a krate: they only filter Kollection */}
          {view === 'collection' && (
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {availableGenres.map(g => (
                <Tag key={g} onClick={() => { setGenreFilter(g); setAdvFilters({ ...advFilters, style: 'All' }); }}
                  active={genreFilter === g} size="sm">{g}</Tag>
              ))}
            </div>
          )}
          {view === 'collection' && styles.length > 0 && (
            <div role="group" aria-label="Styles" style={{ display: 'flex', flexWrap: 'wrap', gap: 6,
              maxHeight: '32vh', overflowY: 'auto', paddingBottom: 2 }}>
              {shownStyles.map(([s, n]) => (
                <Tag key={s} size="sm" active={advFilters.style === s} onClick={() =>
                  setAdvFilters({ ...advFilters, style: advFilters.style === s ? 'All' : s })}>
                  {s}{allStyles && <span style={{ opacity: 0.55, marginLeft: 5 }}>{n}</span>}</Tag>
              ))}
              {moreStyles && (
                <button aria-expanded={allStyles} onClick={() => setAllStyles(o => !o)} style={{
                  border: 'none', background: 'transparent', color: 'var(--fg)', padding: '0 8px', minHeight: 22,
                  fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                }}>{allStyles ? 'Show less' : `+ ${styles.length - shownStyles.length} more`}</button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EmptyCollection({ onAddRecord, onOpenImport }) {
  return (
    <div style={{
      maxWidth: 520, margin: '60px auto 0', padding: 36, textAlign: 'center',
      borderRadius: 16, border: '1px dashed var(--border)',
    }}>
      <div style={{
        width: 64, height: 64, borderRadius: 32, margin: '0 auto 18px',
        background: 'var(--accent)', color: 'var(--on-accent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>
        </svg>
      </div>
      <h2 style={{ margin: '0 0 6px', fontSize: 24, fontWeight: 600, letterSpacing: -0.4 }}>
        Your shelves are empty
      </h2>
      <p style={{ margin: '0 0 22px', color: 'var(--dim)', fontSize: 13, lineHeight: 1.5 }}>
        Add your first record manually, or pull your collection straight from Discogs.
      </p>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
        <button onClick={onAddRecord} style={{
          padding: '10px 18px', borderRadius: 8, border: 'none',
          background: 'var(--accent)', color: 'var(--on-accent)',
          fontSize: 13, fontWeight: 600,
          fontFamily: 'inherit', cursor: 'pointer',
        }}>Add your first record</button>
        <button onClick={onOpenImport} style={{
          padding: '10px 18px', borderRadius: 8,
          background: 'var(--soft)', color: 'var(--fg)',
          border: 'none',
          fontSize: 13, fontWeight: 600,
          fontFamily: 'inherit', cursor: 'pointer',
        }}>Import from Discogs</button>
      </div>
    </div>
  );
}

Object.assign(window, { CollectorStudio });
