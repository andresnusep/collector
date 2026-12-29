// Mobile companion — gig-ready quick reference

function MobileApp({ records, set, currentSetName, crates, savedSets, gigs,
                     onSaveSet, onCreateSet, onRenameSet, onDeleteSet, onChangeSetTracks, onPackSet, onToggleMix,
                     onAddGig, onUpdateGig, onDeleteGig,
                     profile, setProfile, user, onSignOut,
                     discogsSync, syncNotice, onOpenImport, onAddRecord,
                     onRenameCrate, onDeleteCrate, recordActions, onSetTrackBpm,
                     backup, darkMode, setTheme, accent }) {
  const [tab, setTab] = React.useState('now');
  // Sync tab readings, kept here so they survive switching tabs
  const [deckBpms, setDeckBpms] = React.useState([null, null]);
  const [libPage, setLibPage] = React.useState('records'); // 'records' | 'crates' | 'dig'
  const [openCrateId, setOpenCrateId] = React.useState(null);
  const [libSearch, setLibSearch] = React.useState('');
  const [libOpenId, setLibOpenId] = React.useState(null); // record to show opened up
  const [dailyOpen, setDailyOpen] = React.useState(false);
  const [tapTid, setTapTid] = React.useState(null); // swiped in Library, to tap its BPM
  const tapped = tapTid && window.parseTrackId(tapTid);
  const libraryActions = { ...recordActions, onTapBpm: setTapTid };
  const [profilePage, setProfilePage] = React.useState(null); // null | 'main' | 'calendar' | 'stats' | 'backup'
  const upcoming = (gigs || []).filter(g => gigStatus(g) === 'upcoming');
  const [openSetId, setOpenSetId] = React.useState(null); // set open in the Sets tab
  const findSet = (id) => (savedSets || []).find(s => s.id === id);

  // ── Gig: which set is playing, and where in it. Kept on this device so the
  // place isn't lost when the phone closes the app mid-gig.
  const [gig, setGig] = React.useState(() => {
    try { return JSON.parse(localStorage.getItem('cs-gig-now')) || {}; } catch { return {}; }
  });
  React.useEffect(() => { localStorage.setItem('cs-gig-now', JSON.stringify(gig)); }, [gig]);
  // Same track, new place: its record's tracklist changed.
  React.useEffect(() => {
    const onMoved = ({ detail: { recordId, map } }) => {
      const move = (tid) => tid && movedTrackIds([tid], recordId, map)[0];
      setGig(g => ({ ...g, tid: move(g.tid), prevTid: move(g.prevTid) }));
    };
    window.addEventListener('cs-tracks-moved', onMoved);
    return () => window.removeEventListener('cs-tracks-moved', onMoved);
  }, []);
  // Until one is picked: the set for the next gig, else the newest set.
  const nextGigSet = [...upcoming]
    .sort((a, b) => (a.playedAt || '9999').localeCompare(b.playedAt || '9999'))
    .map(g => findSet(g.setId)).find(Boolean);
  const gigSet = findSet(gig.setId) || nextGigSet || (savedSets || []).at(-1);
  const queue = React.useMemo(
    () => resolveTracks(gigSet?.trackIds, records), [gigSet?.trackIds, records]);
  // Follow the track itself, so editing the set doesn't change what's playing.
  const samePlace = gig.setId === gigSet?.id;
  const found = samePlace ? queue.findIndex(q => q.tid === gig.tid) : 0;
  const position = found >= 0 ? found : Math.max(0, Math.min(gig.idx || 0, queue.length - 1));
  const playAt = (i, goingBack = false) => {
    const idx = (i + queue.length) % queue.length;
    // The track mixed out of: the one playing now, or going back, the one before.
    const prevTid = goingBack ? queue[idx - 1]?.tid : queue[position].tid;
    setGig({ setId: gigSet.id, idx, tid: queue[idx].tid, prevTid });
  };

  // ── "+" on a track. The first tap asks which set; after that it keeps adding
  // to the same one, and a message says where the track went. "More sets" there,
  // or the ✓ on a track, lists every set so it can be in several.
  const [addSetId, setAddSetId] = React.useState(null);
  const [picking, setPicking] = React.useState(null); // null | { tid?, title?, many? }
  const [added, setAdded] = React.useState(null); // { text, tid?, title? }
  const addSet = findSet(addSetId);
  const addTrackIds = React.useMemo(() => new Set(addSet?.trackIds), [addSet?.trackIds]);
  React.useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 6000);
    return () => clearTimeout(timer);
  }, [added]);
  const addTo = (id, name) => {
    setAddSetId(id);
    setAdded(id ? { text: `Tap + to add to ${name}` } : null);
  };
  const onAddTrack = (tid, title) => {
    if (!addSet || addTrackIds.has(tid)) { setAdded(null); setPicking({ tid, title, many: !!addSet }); return; }
    onChangeSetTracks(addSet.id, [...addSet.trackIds, tid]);
    setAdded({ text: `Added to ${addSet.name}`, tid, title });
  };
  // `id` is null for a new set.
  const pickSet = (id, newName) => {
    const { tid, title, many } = picking;
    const target = findSet(id);
    const has = !!tid && !!target?.trackIds.includes(tid);
    if (!target) id = onCreateSet(newName, tid ? [tid] : []);
    else if (tid && !has) onChangeSetTracks(id, [...target.trackIds, tid]);
    else if (many) onChangeSetTracks(id, target.trackIds.filter(x => x !== tid));
    if (many) {
      // Keep adding to the same set, unless this track was just moved out of it
      if (!has && !addTrackIds.has(tid)) setAddSetId(id);
      return;
    }
    setPicking(null);
    const name = target ? target.name : newName;
    if (!tid) { addTo(id, name); return; }
    setAddSetId(id);
    setAdded({ text: `Added to ${name}`, tid, title });
  };

  // ── Set edits save right away, so each one can be undone for a few seconds.
  const [undo, setUndo] = React.useState(null); // { id, trackIds, text }
  React.useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);
  const editSet = (target, trackIds, text) => {
    setUndo({ id: target.id, trackIds: target.trackIds, text });
    onChangeSetTracks(target.id, trackIds);
  };

  // The web version still has a builder. If it holds something that isn't saved
  // as a set, offer it in Sets.
  const draftQueue = resolveTracks(set, records);
  const webDraft = draftQueue.length > 0
    && !(savedSets || []).some(s => s.trackIds.join() === set.join())
    ? { name: currentSetName || 'From the web builder', queue: draftQueue } : null;

  const daily = React.useMemo(
    () => dailyRecords(records, savedSets || NO_TRACKS)[0], [records, savedSets, tab]);
  const openSet = findSet(openSetId);
  const bg = darkMode ? '#222222' : '#F1F1F1';
  const fg = darkMode ? '#F1F1F1' : '#222222';
  const soft = darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
  const border = darkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';

  return (
    <div style={{
      width: '100%', height: '100%',
      background: bg, color: fg,
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
      fontFamily: 'Figtree, -apple-system, system-ui, sans-serif',
      position: 'relative',
      // The tab bar floats over the pages, so they leave this much room at the end.
      '--bar-bottom': 'max(12px, calc(env(safe-area-inset-bottom) - 8px))',
      '--bar-room': 'calc(84px + var(--bar-bottom))',
    }}>
      <div style={{
        flexShrink: 0, height: 56, padding: '10px 18px 6px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{
          fontSize: 12, opacity: 0.7,
        }}>Kollector Studio</div>
        {profile && (
          <ProfileAvatar profile={profile} size={32}
            onClick={() => setProfilePage('main')} />
        )}
      </div>

      {syncNotice}

      {profilePage && profile && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 50, background: bg,
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          <div style={{
            flexShrink: 0, padding: '10px 14px',
            display: 'flex', alignItems: 'center', gap: 10,
            borderBottom: `1px solid ${border}`,
          }}>
            <button aria-label="Back" onClick={() => setProfilePage(profilePage === 'main' ? null : 'main')} style={{
              width: 40, height: 40, borderRadius: 20,
              border: `1px solid ${border}`, background: 'transparent',
              color: fg, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 16, lineHeight: 1, padding: 0,
            }}>‹</button>
            <div style={{
              fontSize: 12, opacity: 0.7,
            }}>{profilePage === 'main' ? 'Profile' : 'Back to profile'}</div>
          </div>
          {profilePage === 'stats' ? (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px 20px' }}>
              <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.6, marginBottom: 14 }}>Stats</div>
              <MobileStats records={records} savedSets={savedSets || NO_TRACKS}
                onOpenArtist={(name) => {
                  setLibSearch(name); setLibPage('records'); setTab('lib'); setProfilePage(null);
                }} />
            </div>
          ) : profilePage === 'backup' ? (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px 20px' }}>
              <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.6, marginBottom: 6 }}>Backup</div>
              <div style={{ fontSize: 14, color: 'var(--dim)', lineHeight: 1.45, marginBottom: 16 }}>
                Your records, sets, crates and gigs.
              </div>
              {backup}
            </div>
          ) : profilePage === 'calendar' ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingTop: 14 }}>
              <MobileCalendar gigs={gigs || []} savedSets={savedSets || []}
                onAddGig={onAddGig} onUpdateGig={onUpdateGig} onDeleteGig={onDeleteGig}
                accent={accent} fg={fg} soft={soft} border={border} />
            </div>
          ) : (
          <div style={{ flex: 1, overflowY: 'auto', padding: '10px 14px 20px' }}>
            <div style={{ marginBottom: 14, borderRadius: 10, border: `1px solid ${border}`, background: soft }}>
              {[
                { page: 'calendar', icon: Icon.Calendar, label: 'Calendar',
                  note: upcoming.length ? `${upcoming.length} upcoming` : 'No upcoming gigs' },
                { page: 'stats', icon: Icon.Grid, label: 'Stats',
                  note: plural(records.length, 'record') },
                { page: 'backup', icon: Icon.Download, label: 'Backup', note: 'Every day' },
              ].map((row, i) => (
                <button key={row.page} onClick={() => setProfilePage(row.page)} style={{
                  width: '100%', minHeight: 56, padding: '10px 14px',
                  display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
                  border: 'none', borderTop: i ? `1px solid ${border}` : 'none', background: 'transparent',
                  color: fg, fontFamily: 'inherit', cursor: 'pointer',
                }}>
                  {row.icon}
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{row.label}</span>
                  <span style={{ fontSize: 12, opacity: 0.6 }}>{row.note}</span>
                  <span style={{ opacity: 0.4, fontSize: 16 }}>›</span>
                </button>
              ))}
              <div style={{ minHeight: 56, padding: '6px 6px 6px 14px', boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', gap: 12, borderTop: `1px solid ${border}` }}>
                {darkMode ? Icon.Moon : Icon.Sun}
                <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>Look</span>
                <ThemeSwitch theme={darkMode ? 'dark' : 'light'} onChange={setTheme} height={38} />
              </div>
            </div>
            <ProfilePage hideCalendar profile={profile} setProfile={setProfile}
              records={records} savedSets={savedSets || []} gigs={gigs || []}
              user={user} onSignOut={onSignOut} />
            {onSignOut && (
              <div style={{ marginTop: 20, paddingTop: 16, borderTop: `1px solid ${border}` }}>
                <div style={{ fontSize: 11, opacity: 0.55, marginBottom: 6 }}>
                  {user?.email}
                </div>
                <button onClick={() => { if (confirm('Sign out?')) onSignOut(); }} style={{
                  width: '100%', padding: 10, borderRadius: 8,
                  background: 'transparent', border: `1px solid ${border}`,
                  color: fg, fontFamily: 'inherit',
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.5, cursor: 'pointer',
                }}>Sign out</button>
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {dailyOpen && (
        <MobileDaily records={records} savedSets={savedSets || NO_TRACKS} onClose={() => setDailyOpen(false)}
          onSeeTracks={(r) => {
            setLibSearch(r.title); setLibOpenId(r.id); setLibPage('records'); setTab('lib'); setDailyOpen(false);
          }} />
      )}

      {tab === 'now' && (
        <MobileNow queue={queue} position={position} playAt={playAt} records={records}
          savedSets={savedSets || []} gigSet={gigSet}
          onPickSet={(id) => setGig({ setId: id, idx: 0 })}
          onAddTracks={() => { addTo(gigSet?.id || null, gigSet?.name); setTab('lib'); }}
          onAddSuggestion={(tid, title) =>
            editSet(gigSet, [...gigSet.trackIds, tid], `Added ${title}`)}
          onTapBpm={() => setTab('sync')}
          prevTid={samePlace ? gig.prevTid : null} onToggleMix={onToggleMix}
          onSetNote={recordActions.onSetTrackNote}
          accent={accent} fg={fg} bg={bg} border={border} />
      )}
      {tab === 'set' && (openSet ? (
        <MobileSetPage key={openSet.id} savedSet={openSet} records={records}
          onBack={() => setOpenSetId(null)}
          onRename={(name) => onRenameSet(openSet.id, name)}
          onDelete={() => { onDeleteSet(openSet.id); setOpenSetId(null); setUndo(null); }}
          onChange={(trackIds, text) => editSet(openSet, trackIds, text)}
          onPack={(packed) => onPackSet(openSet.id, packed)}
          onSetEnergy={(tid, n) => recordActions.onSetTrackEnergy(...splitTrackId(tid), n)}
          onAddTracks={() => { addTo(openSet.id, openSet.name); setTab('lib'); }}
          onPlay={() => { setGig({ setId: openSet.id, idx: 0 }); setTab('now'); }} />
      ) : (
        <MobileSetsHub savedSets={savedSets || []} records={records} webDraft={webDraft}
          onSaveWebDraft={() => onSaveSet(webDraft.name)}
          onCreateSet={(name) => setOpenSetId(onCreateSet(name))}
          onOpenSet={setOpenSetId} />
      ))}
      {tab === 'lib' && libPage === 'crates' && (
        <MobileCrates crates={crates || []} records={records}
          openCrateId={openCrateId} setOpenCrateId={setOpenCrateId}
          accent={accent} fg={fg} soft={soft} border={border}
          addSet={addSet} addTrackIds={addTrackIds} onAddTrack={onAddTrack}
          onMakeSet={(name) => addTo(onCreateSet(name), name)}
          onRenameCrate={onRenameCrate} onDeleteCrate={onDeleteCrate} setLibPage={setLibPage}
          recordActions={libraryActions} />
      )}
      {tab === 'lib' && libPage !== 'crates' && (
        <MobileLibrary page={libPage} key={libOpenId} openId={libOpenId} records={records}
          daily={libSearch ? null : daily} onOpenDaily={() => setDailyOpen(true)}
          search={libSearch} setSearch={setLibSearch}
          discogsSync={discogsSync} onOpenImport={onOpenImport}
          onAddRecord={onAddRecord} recordActions={libraryActions} setLibPage={setLibPage}
          addTrackIds={addTrackIds} onAddTrack={onAddTrack}
          accent={accent} fg={fg} soft={soft} border={border} />
      )}
      {tab === 'sync' && (
        <MobileSync bpms={deckBpms} setBpms={setDeckBpms}
          records={records} savedSets={savedSets} setTrackIds={gigSet?.trackIds || NO_TRACKS} onSetTrackBpm={onSetTrackBpm}
          nowTid={queue[position]?.tid} nextTid={queue[(position + 1) % queue.length]?.tid}
          accent={accent} fg={fg} bg={bg} darkMode={darkMode} />
      )}
      {tapped && (
        <TapOneTrack key={tapTid} tid={tapTid} record={tapped.record} track={tapped.track}
          onSave={(bpm) => onSetTrackBpm(tapped.record.id, tapped.idx, bpm)}
          onClose={() => setTapTid(null)} accent={accent} fg={fg} darkMode={darkMode} />
      )}
      {picking && (
        <MobileSetPicker title={picking.many ? 'In these sets' : picking.tid ? 'Add to a set' : 'Switch set'} subtitle={picking.title}
          savedSets={savedSets || []} records={records} selectedId={addSetId}
          trackId={picking.many ? picking.tid : null}
          onPick={(id) => pickSet(id)} onCreate={(name) => pickSet(null, name)}
          onClose={() => setPicking(null)} />
      )}
      {/* Tab bar */}
      <div style={{
        position: 'absolute', left: 14, right: 14, bottom: 'var(--bar-bottom)', zIndex: 30,
        display: 'flex', padding: 6,
      }}>
        <div className="glass" style={{ position: 'absolute', inset: 0, borderRadius: 33 }} />
        {undo && (tab === 'set' || tab === 'now') && (
          <UndoBar text={undo.text} onAction={() => {
            onChangeSetTracks(undo.id, undo.trackIds);
            setUndo(null);
          }} />
        )}
        {added && tab === 'lib' && (
          <UndoBar text={added.text} action={added.tid ? 'More sets' : 'Change'} onAction={() => {
            setPicking({ tid: added.tid, title: added.title, many: !!added.tid });
            setAdded(null);
          }} />
        )}
        {[
          { id: 'now', label: 'Gig', icon: Icon.Disc },
          { id: 'sync', label: 'Sync', icon: Icon.Tap },
          { id: 'lib', label: 'Library', icon: Icon.Dig },
          { id: 'set', label: 'Sets', icon: Icon.Deck },
        ].map(t => (
          <button key={t.id} onClick={() => {
            // Tapping the tab you're on goes back to its first page
            if (t.id === tab) { setOpenSetId(null); setOpenCrateId(null); }
            setTab(t.id);
          }} style={{
            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
            position: 'relative', padding: '6px 0', background: 'transparent', border: 'none',
            // The accent is hard to read as text on the light background
            color: tab === t.id ? (darkMode ? accent : fg) : (darkMode ? 'rgba(241,241,241,0.75)' : 'rgba(34,34,34,0.72)'),
            cursor: 'pointer', fontFamily: 'inherit',
          }}>
            <div style={{
              width: 26, height: 26, borderRadius: 13,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: tab === t.id ? accent : 'transparent',
              color: tab === t.id ? 'var(--on-accent)' : 'inherit',
            }}>{t.icon}</div>
            <span style={{
              fontSize: 12, fontWeight: 600,
            }}>{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Camelot harmonic distance lives in atoms.jsx → window.camelotDistance.

// ─────────── Now (gig mode) ───────────

function MobileNow({ queue, position, playAt, records, savedSets, gigSet, onPickSet,
                    onAddTracks, onAddSuggestion, onTapBpm, prevTid, onToggleMix, onSetNote,
                    accent, fg, bg, border }) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const current = queue[position];
  useScreenOn(!!current);
  // Changing track sends a quiet wave across the BPM card.
  const card = React.useRef(null);
  const change = (e, to, goingBack) => {
    dotWave(e.currentTarget, { over: card.current, colors: ['#F5B400'], strongest: 0.8 });
    playAt(to, goingBack);
  };
  // iTunes preview playback — shared <audio> element, one-track-at-a-time.
  const audioRef = React.useRef(null);
  const [playingTid, setPlayingTid] = React.useState(null);
  const [loadingTid, setLoadingTid] = React.useState(null);
  const [missTid, setMissTid] = React.useState(null); // one-shot "no preview" flash

  const stop = React.useCallback(() => {
    const a = audioRef.current;
    if (a) { a.pause(); a.currentTime = 0; }
    setPlayingTid(null);
  }, []);

  const togglePreview = React.useCallback(async (tid, artist, title) => {
    if (playingTid === tid) { stop(); return; }
    if (!window.iTunesPreview) return;
    stop();
    setLoadingTid(tid);
    try {
      const url = await window.iTunesPreview.getPreview(tid, artist, title);
      if (!url) {
        setMissTid(tid);
        setTimeout(() => setMissTid(m => (m === tid ? null : m)), 1500);
        return;
      }
      const a = audioRef.current;
      if (!a) return;
      a.src = url;
      try { await a.play(); setPlayingTid(tid); }
      catch { setPlayingTid(null); }
    } finally {
      setLoadingTid(null);
    }
  }, [playingTid, stop]);

  // Stop playback when the current track changes or the component unmounts.
  React.useEffect(() => { stop(); }, [current && current.tid, stop]);
  React.useEffect(() => () => stop(), [stop]);

  // ── Mix suggestions: tracks from RECORDS YOU BROUGHT (the unique
  // records referenced by the playing set/queue), minus tracks already
  // in the set and the now-playing one. DJ workflow — you can only spin
  // what's physically with you at the booth. Hooks must stay above the
  // early-return guard so order is stable.
  const curBpm = current && current.track ? current.track.bpm : null;
  const curKey = current && current.track ? current.track.key : null;
  const suggestions = React.useMemo(() => {
    if (!current || curBpm == null) return [];
    const cd = window.camelotDistance || (() => 3);
    const pool = [];
    const setTids = new Set(queue.map(q => q.tid));
    for (const record of new Set(queue.map(q => q.record))) {
      record.tracks.forEach((track, i) => {
        const tid = `${record.id}-${i}`;
        if (track.bpm != null && !setTids.has(tid)) pool.push({ tid, record, track });
      });
    }
    const scored = pool.map(q => {
      const bpmDiff = Math.abs(q.track.bpm - curBpm);
      const keyPenalty = cd(curKey, q.track.key);
      return { ...q, bpmDiff, keyPenalty, score: bpmDiff * 2 + keyPenalty };
    });
    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, 3);
  }, [current, queue, curBpm, curKey]);

  // Next 3 tracks in queue order (wraps around).
  const upNext = React.useMemo(() => {
    if (!queue || queue.length < 2) return [];
    const out = [];
    for (let k = 1; k <= 3 && k < queue.length; k++) {
      const idx = (position + k) % queue.length;
      out.push({ ...queue[idx], qIdx: idx });
    }
    return out;
  }, [queue, position]);

  const picker = pickerOpen && (
    <MobileSetPicker title="Play a set" savedSets={savedSets} records={records} selectedId={gigSet?.id}
      onPick={(id) => { onPickSet(id); setPickerOpen(false); }} onClose={() => setPickerOpen(false)} />
  );
  const setButton = gigSet && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
      <button onClick={() => setPickerOpen(true)} aria-label={`Playing ${gigSet.name}. Choose another set`} style={{
        flex: 1, minWidth: 0, height: 44, padding: 0, border: 'none', background: 'transparent', color: fg,
        display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'inherit',
        fontSize: 18, fontWeight: 700, cursor: 'pointer',
      }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{gigSet.name}</span>
        <span style={{ opacity: 0.5, fontSize: 11 }}>▼</span>
      </button>
      {current && <span style={{ fontSize: 14, color: 'var(--dim)', fontVariantNumeric: 'tabular-nums' }}>
        {position + 1} of {queue.length}</span>}
    </div>
  );
  const partnerIds = React.useMemo(
    () => current ? mixPartners(records, current.tid) : [], [records, current?.tid]);
  if (!current) return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 18px var(--bar-room)' }}>
      {setButton}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', gap: 16, textAlign: 'center', fontSize: 14, color: 'var(--dim)' }}>
        {gigSet ? 'This set has no tracks yet.' : 'Make a set and it plays here.'}
        <button onClick={onAddTracks} style={phoneButtonMain}>Add tracks</button>
      </div>
      {picker}
    </div>
  );
  const r = current.record, t = current.track;
  const previewState = (tid) => loadingTid === tid ? 'loading'
    : playingTid === tid ? 'playing' : missTid === tid ? 'miss' : 'idle';
  const sectionTitle = { fontSize: 14, fontWeight: 700, marginBottom: 2 };
  const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

  const previous = prevTid && prevTid !== current.tid ? resolveTracks([prevTid], records)[0] : null;
  const mixed = previous && partnerIds.includes(previous.tid);
  const goodMixes = resolveTracks(partnerIds, records);
  const matches = suggestions.filter(s => !partnerIds.includes(s.tid));
  const inThisSet = new Set(queue.map(q => q.record.id));

  // One line in Up next or Suggestions. Tapping the text plays it, if it can.
  const row = ({ tid, record, track }, { note, fits, onOpen, action }) => (
    <div key={tid} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60,
      borderBottom: `1px solid ${border}` }}>
      <div onClick={onOpen} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12,
        padding: '8px 0', cursor: onOpen ? 'pointer' : 'default' }}>
        <RecordCover hue={record.cover.hue} shape={record.cover.shape} imageUrl={record.cover.image}
          title={record.title} artist={record.artist} size={44}
          style={{ width: 44, height: 44, borderRadius: 4, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...ellipsis, fontSize: 14, fontWeight: 600 }}>{track.title}</div>
          <div style={{ ...ellipsis, fontSize: 12, color: 'var(--dim)', marginTop: 1 }}>
            {track.fav && <FavoriteHeart inline />}
            {fits && <span aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4,
              background: 'var(--match)', marginRight: 5 }} />}{note}</div>
        </div>
        <PitchNumbers track={track} playingBpm={t.bpm} />
      </div>
      {action}
    </div>
  );

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column',
      padding: '0 18px var(--bar-room)', overflowY: 'auto' }}>
      {/* Preload=none keeps mobile from buffering before the user hits play */}
      <audio ref={audioRef} style={{ display: 'none' }} preload="none"
        onEnded={() => setPlayingTid(null)} />
      {setButton}
      {picker}

      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexShrink: 0 }}>
        <RecordCover hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image}
          title={r.title} artist={r.artist} size={120}
          style={{ width: 120, height: 120, borderRadius: 6, flexShrink: 0,
            boxShadow: '0 12px 28px rgba(0,0,0,0.35)' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 20, fontWeight: 600, letterSpacing: -0.4, lineHeight: 1.15,
            overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          }}>{t.title}</div>
          <div style={{ fontSize: 14, lineHeight: 1.3, color: 'var(--dim)', marginTop: 6, overflow: 'hidden',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {t.fav && <FavoriteHeart inline />}{t.n ? `${t.n} · ` : ''}{r.artist}</div>
        </div>
        <PreviewBtn state={previewState(current.tid)} size={44}
          onClick={() => togglePreview(current.tid, r.artist, t.title || r.title)}
          accent={accent} fg={fg} border={border} />
      </div>

      {/* The one thing to read from across the booth is the BPM */}
      <div ref={card} style={{ background: accent, color: 'var(--on-accent)', borderRadius: 14, padding: '18px 16px 16px',
        position: 'relative', overflow: 'hidden',
        margin: '22px 0 8px', flexShrink: 0, minHeight: 128, boxSizing: 'border-box',
        display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div key={current.tid} className="cs-enter" style={{ animation: 'cs-enter 320ms ease-out' }}>
          {t.bpm != null ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 'min(104px, calc(40vw - 52px))', fontWeight: 600, lineHeight: 0.8,
                letterSpacing: '-0.05em', marginLeft: '-0.03em' }}>{t.bpm}</span>
              <span style={{ fontSize: 18, fontWeight: 600 }}>BPM</span>
            </div>
          ) : (
            // As tall as the number, so Next track doesn't move
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
              height: 'calc(min(104px, 40vw - 52px) * 0.8)' }}>
              <span style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.5 }}>No BPM yet</span>
              <button onClick={onTapBpm} style={{ ...phoneButton, border: 'none',
                background: '#222222', color: '#F1F1F1' }}>Tap it in Sync</button>
            </div>
          )}
        </div>
        {/* Always these three in the same place, so the eye knows where to go */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 76px' }}>
          {[['Key', t.key || '–'], ['RPM', r.rpm && r.rpm !== 33 ? r.rpm : '33⅓'],
            ['Energy', t.energy >= 1 && t.energy <= 5 ? (
              <span role="img" aria-label={`${t.energy} of 5`} style={{ display: 'flex', alignItems: 'center', gap: 5, height: 24 }}>
                {[1, 2, 3, 4, 5].map(n => (
                  <span key={n} style={{ width: 11, height: 11, borderRadius: 6, boxSizing: 'border-box',
                    border: '1.5px solid #222222', background: n <= t.energy ? '#222222' : 'transparent' }} />
                ))}
              </span>
            ) : '–'],
          ].map(([label, value]) => (
            <div key={label}>
              <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 600, lineHeight: '24px' }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexShrink: 0 }}>
        <button onClick={(e) => change(e, position - 1, true)} aria-label="Previous track"
          style={{ ...phoneButton, width: 64, minHeight: 60, fontSize: 18, borderRadius: 14 }}>←</button>
        <button onClick={(e) => change(e, position + 1)}
          style={{ ...phoneButton, flex: 1, minHeight: 60, fontSize: 17, fontWeight: 700, borderRadius: 14,
            border: 'none', background: fg, color: bg }}>Next track →</button>
      </div>

      <GigNote key={current.tid} track={t}
        onSave={(note) => onSetNote(r.id, splitTrackId(current.tid)[1], note)} />

      {previous && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--dim)' }}>Mixed from</div>
            <div style={{ ...ellipsis, fontSize: 14, fontWeight: 600 }}>{previous.track.title}</div>
          </div>
          <button onClick={(e) => {
            if (!mixed) dotWave(e.currentTarget, { reach: 90, colors: ['#00BF5A'] });
            onToggleMix(previous.tid, current.tid);
          }} aria-pressed={mixed} style={{
            ...phoneButton, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8,
            ...(mixed && { background: 'var(--match)', color: 'var(--on-accent)', borderColor: 'transparent' }),
          }}>{mixed && Icon.Check} Good mix</button>
        </div>
      )}

      {goodMixes.length > 0 && (
        <div style={{ marginBottom: 22 }}>
          <div style={sectionTitle}>Your good mixes</div>
          {goodMixes.map(m => {
            const at = queue.findIndex(q => q.tid === m.tid);
            return row(m, {
              note: `${m.record.artist}${inThisSet.has(m.record.id) ? '' : ' · record not in this set'}`,
              onOpen: at >= 0 ? () => playAt(at) : undefined,
              action: at >= 0
                ? <PreviewBtn state={previewState(m.tid)} size={40}
                    onClick={() => togglePreview(m.tid, m.record.artist, m.track.title || m.record.title)}
                    accent={accent} fg={fg} border={border} />
                : <button onClick={(e) => { dotWave(e.currentTarget, { reach: 70 }); onAddSuggestion(m.tid, m.track.title); }}
                    aria-label={`Add ${m.track.title} to the set`} style={roundButton(false, border, fg, accent)}>+</button>,
            });
          })}
        </div>
      )}

      {upNext.length > 0 && (
        <div style={{ marginBottom: 22 }}>
          <div style={sectionTitle}>Up next</div>
          {t.bpm != null && <div style={{ fontSize: 12, color: 'var(--dim)' }}>Pitch to match {t.bpm} BPM</div>}
          {upNext.map(u => row(u, {
            note: `${u.track.n ? `${u.track.n} · ` : ''}${u.record.artist}`,
            onOpen: () => playAt(u.qIdx),
            action: <PreviewBtn state={previewState(u.tid)} size={40}
              onClick={() => togglePreview(u.tid, u.record.artist, u.track.title || u.record.title)}
              accent={accent} fg={fg} border={border} />,
          }))}
        </div>
      )}

      {matches.length > 0 && (
        <div>
          <div style={sectionTitle}>Closest matches</div>
          <div style={{ fontSize: 12, color: 'var(--dim)', marginBottom: 2 }}>From the records in this set</div>
          {matches.map(s => row(s, {
            fits: s.keyPenalty <= 1,
            note: ['Same key', 'Key fits', 'Key is close'][Math.ceil(s.keyPenalty)] || 'Key clashes',
            action: <button onClick={(e) => { dotWave(e.currentTarget, { reach: 70 }); onAddSuggestion(s.tid, s.track.title); }}
              aria-label={`Add ${s.track.title} to the set`} style={roundButton(false, border, fg, accent)}>+</button>,
          }))}
        </div>
      )}
    </div>
  );
}

function roundButton(on, border, fg, accent) {
  return {
    width: 40, height: 40, borderRadius: 20, padding: 0, flexShrink: 0, cursor: 'pointer',
    border: on ? 'none' : `1px solid ${border}`, background: on ? accent : 'transparent',
    color: on ? 'var(--on-accent)' : fg, fontFamily: 'inherit', fontSize: 18, fontWeight: 700, lineHeight: 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  };
}

// Compact play/pause circle for iTunes previews.
// States: 'idle' | 'loading' | 'playing' | 'miss'
function PreviewBtn({ state, size, onClick, accent, fg, border }) {
  const s = size || 30;
  let bg = 'transparent', color = fg, bd = border, content;
  if (state === 'playing') { bg = accent; color = 'var(--on-accent)'; bd = accent;
    content = <span style={{ fontSize: Math.round(s * 0.38), lineHeight: 1 }}>❚❚</span>; }
  else if (state === 'loading') { content = <span style={{
    fontSize: Math.round(s * 0.32),
    opacity: 0.65,
  }}>…</span>; }
  else if (state === 'miss') { bd = 'rgba(220,60,60,0.55)'; color = 'rgba(220,60,60,0.9)';
    content = <span style={{ fontSize: Math.round(s * 0.38), lineHeight: 1 }}>✕</span>; }
  else { content = <span style={{ fontSize: Math.round(s * 0.42), lineHeight: 1,
    marginLeft: Math.round(s * 0.06) }}>▶</span>; }
  return (
    <button onClick={onClick} title="Preview 30s"
      style={{
        width: s, height: s, borderRadius: s / 2, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: bg, color: color,
        border: `1px solid ${bd}`, cursor: 'pointer',
        padding: 0, fontFamily: 'inherit', fontWeight: 700,
        transition: 'background 0.15s, color 0.15s, border-color 0.15s',
      }}>{content}</button>
  );
}

function BackHeader({ onBack, title, fg, border }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '4px 0 14px',
    }}>
      <button aria-label="Back" onClick={onBack} style={{
        width: 40, height: 40, borderRadius: 20,
        border: `1px solid ${border}`, background: 'transparent',
        color: fg, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 16, lineHeight: 1, flexShrink: 0, padding: 0,
      }}>‹</button>
      <div style={{
        fontSize: 12, opacity: 0.7,
      }}>{title}</div>
    </div>
  );
}

// ─────────── Crates explorer ───────────

function MobileCrates({ crates, records, openCrateId, setOpenCrateId, accent, fg, soft, border,
                        addSet, addTrackIds, onAddTrack, onMakeSet, setLibPage,
                        onRenameCrate, onDeleteCrate, recordActions }) {
  const [naming, setNaming] = React.useState(false); // new-crate or rename form open
  const [crateSearch, setCrateSearch] = React.useState('');
  const [crateSort, setCrateSort] = React.useState('recent');
  const [insideSearch, setInsideSearch] = React.useState('');
  const [insideSort, setInsideSort] = React.useState('recent');
  const [insideChoice, setInsideGenre] = React.useState('All');
  const open = crates.find(c => c.id === openCrateId);

  // Reset inside-crate filters whenever we open a different crate
  React.useEffect(() => {
    setInsideSearch('');
    setInsideSort('recent');
    setInsideGenre('All');
    setNaming(false);
  }, [openCrateId]);

  const recordCount = (c) => c.recordIds.filter(id => records.some(r => r.id === id)).length;
  const headerButton = {
    height: 40, padding: '0 12px', borderRadius: 8, border: `1px solid ${border}`,
    background: 'transparent', color: fg, fontFamily: 'inherit',
    fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
  };

  if (open) {
    const openRecs = open.recordIds
      .map(id => records.find(r => r.id === id)).filter(Boolean);
    const insideGenres = genreOptions(openRecs);
    const insideGenre = insideGenres.includes(insideChoice) ? insideChoice : 'All';
    const filtered = filterAndSort(openRecs,
      { search: insideSearch, genre: insideGenre, sortBy: insideSort });
    return (
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px var(--bar-room)' }}>
        <BackHeader onBack={() => setOpenCrateId(null)} title="Crates" fg={fg} border={border} />
        {naming ? (
          <MobileNameForm autoFocus initial={open.name} placeholder="Crate name" submitLabel="Save"
            onSubmit={(name) => { onRenameCrate(open.id, name); setNaming(false); }}
            onCancel={() => setNaming(false)} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 24, fontWeight: 600, letterSpacing: -0.5,
              overflowWrap: 'anywhere' }}>{open.name}</div>
            <button onClick={() => setNaming(true)} style={headerButton}>Rename</button>
            <button style={headerButton} onClick={() => {
              if (!confirm(`Delete the crate "${open.name}"? The records stay in your library.`)) return;
              onDeleteCrate(open.id);
              setOpenCrateId(null);
            }}>Delete</button>
          </div>
        )}
        <div style={{ fontSize: 13, color: 'var(--dim)', marginBottom: 10 }}>
          {filtered.length === openRecs.length ? '' : `${filtered.length} of `}{plural(openRecs.length, 'record')}</div>

        <MobileSearchFilter search={insideSearch} setSearch={setInsideSearch}
          placeholder="Search in this crate"
          sortBy={insideSort} setSortBy={setInsideSort}
          genre={insideGenre} setGenre={setInsideGenre} genres={insideGenres}
          fg={fg} soft={soft} border={border} />

        {openRecs.length > 0 && addSet?.name !== open.name && (
          <button onClick={() => onMakeSet(open.name)}
            style={{ ...phoneButton, width: '100%', marginBottom: 12 }}>Make a set from this crate</button>
        )}
        {openRecs.length === 0 && (
          <div style={{ padding: '20px 0', fontSize: 13, opacity: 0.7 }}>
            Nothing in here yet. Open a record and tap Crates to add it.
          </div>
        )}
        <MobileRecordGrid records={filtered} accent={accent} fg={fg} border={border}
          addTrackIds={addTrackIds} onAddTrack={onAddTrack}
          recordActions={recordActions} />
      </div>
    );
  }

  const q = crateSearch.trim().toLowerCase();
  let visibleCrates = q
    ? crates.filter(c => c.name.toLowerCase().includes(q))
    : crates;
  visibleCrates = [...visibleCrates];
  if (crateSort === 'name') {
    visibleCrates.sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
  } else if (crateSort === 'size') {
    visibleCrates.sort((a, b) => recordCount(b) - recordCount(a));
  }
  // 'recent' = keep original order (list is already in created order)

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px var(--bar-room)' }}>
      <LibraryHeader page="crates" setPage={setLibPage}
        note={plural(crates.length, 'crate')}>
        <button onClick={() => setNaming(n => !n)} aria-label="New crate"
          style={{ ...roundButton(true, border, fg, accent), width: 44, height: 44, borderRadius: 22, fontSize: 22 }}>+</button>
      </LibraryHeader>
      {naming && (
        <MobileNameForm autoFocus placeholder="New crate name" submitLabel="Create"
          onSubmit={(name) => { recordActions.onNewCrate(name); setNaming(false); }}
          onCancel={() => setNaming(false)} />
      )}
      {crates.length > 8 && (
        <>
          <MobileSearchRow search={crateSearch} setSearch={setCrateSearch}
            placeholder="Search crates…"
            fg={fg} soft={soft} border={border} />
          <CrateSortBar sortBy={crateSort} setSortBy={setCrateSort}
            fg={fg} soft={soft} border={border} />
        </>
      )}

      {crates.length === 0 ? (
        <div style={{
          padding: 30, textAlign: 'center', borderRadius: 10,
          border: `1px dashed ${border}`, opacity: 0.7, fontSize: 12,
        }}>
          No crates yet. Tap + to make one.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 20 }}>
          {visibleCrates.map(c => {
            const covers = c.recordIds.slice(0, 3)
              .map(id => records.find(r => r.id === id)).filter(Boolean);
            return (
              <button key={c.id} onClick={() => setOpenCrateId(c.id)} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: 10,
                borderRadius: 10, background: soft, border: 'none',
                cursor: 'pointer', color: fg, fontFamily: 'inherit', textAlign: 'left',
              }}>
                <div style={{
                  position: 'relative', width: 60, height: 48, flexShrink: 0,
                }}>
                  {covers.length === 0 ? (
                    <div style={{
                      position: 'absolute', inset: 0, borderRadius: 4,
                      border: `1px dashed ${border}`, opacity: 0.5,
                    }} />
                  ) : covers.map((r, i) => (
                    <div key={r.id} style={{
                      position: 'absolute', top: 0, bottom: 0,
                      left: i * 10, width: 48, borderRadius: 3, overflow: 'hidden',
                      boxShadow: i > 0 ? '-4px 0 8px rgba(0,0,0,0.2)' : 'none',
                    }}>
                      <RecordCover hue={r.cover.hue} shape={r.cover.shape}
                        imageUrl={r.cover.image}
                        title={r.title} artist={r.artist} size={48}
                        style={{ width: '100%', height: '100%' }} />
                    </div>
                  ))}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 2 }}>{plural(recordCount(c), 'record')}</div>
                </div>
                <div style={{ opacity: 0.4, fontSize: 16 }}>›</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────── Library (all records) ───────────

// "+" in the Library: add by hand, or check Discogs for new records. With no
// saved login, checking opens the import form.
function MobileAddMenu({ sync, onOpenImport, onAddRecord, onClose }) {
  const check = async () => {
    if (sync.connected || await sync.connect()) sync.sync();
    else { onClose(); onOpenImport(); }
  };
  const status = !sync.connected ? 'Tap to connect'
    : sync.message ? sync.message
    : sync.lastAt ? `Checked ${window.formatAgo(sync.lastAt)}`
    : 'Tap to check for new records';
  const row = (label, note, onClick, disabled) => (
    <button key={label} onClick={onClick} disabled={disabled} style={{
      width: '100%', minHeight: 56, padding: '8px 16px', border: 'none', background: 'transparent',
      color: 'var(--fg)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
    }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{label}</div>
      {note && <div aria-live="polite" style={{ fontSize: 12, color: 'var(--dim)', marginTop: 2 }}>{note}</div>}
    </button>
  );
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
      <div style={{
        position: 'absolute', top: '100%', right: 0, marginTop: 6, width: 260, zIndex: 31, padding: '4px 0',
        background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12,
        boxShadow: '0 12px 32px rgba(0,0,0,0.25)',
      }}>
        {row('Add a record', null, () => { onClose(); onAddRecord(); })}
        {row('Check Discogs', status, check, sync.busy)}
        {sync.connected && row('Discogs settings', null, () => { onClose(); onOpenImport(); }, sync.busy)}
      </div>
    </>
  );
}

// Records and crates are two views of the same shelf; the title switches them.
function LibraryHeader({ page, setPage, note, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12, position: 'relative' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 'min(18px, 4vw)' }}>
          {[['records', 'Records'], ['crates', 'Crates'], ['dig', 'Dig']].map(([id, label]) => (
            <button key={id} onClick={() => setPage(id)} aria-pressed={page === id} style={{
              minHeight: 44, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
              color: 'var(--fg)', opacity: page === id ? 1 : 0.4,
              fontFamily: 'inherit', fontSize: 'min(26px, 6.7vw)', fontWeight: 600, letterSpacing: -0.6,
            }}>{label}</button>
          ))}
        </div>
        <div aria-live="polite" style={{ fontSize: 13, color: 'var(--dim)' }}>{note}</div>
      </div>
      {children}
    </div>
  );
}

function MobileLibrary({ page, records, openId, daily, onOpenDaily, search, setSearch, accent, fg, soft, border,
                         discogsSync, onOpenImport, onAddRecord, recordActions, setLibPage,
                         addTrackIds, onAddTrack }) {
  const [sortBy, setSortBy] = React.useState('recent');
  const [genreChoice, setGenre] = React.useState('All');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const availableGenres = React.useMemo(
    () => genreOptions(records),
    [records]
  );
  const genre = availableGenres.includes(genreChoice) ? genreChoice : 'All';
  const filtered = filterAndSort(records, { search, genre, sortBy });
  const count = plural(records.length, 'record');
  const grid = { accent, fg, border, addTrackIds, onAddTrack, recordActions };
  const top = (
    <>
      <LibraryHeader page={page} setPage={setLibPage}
        note={(filtered.length === records.length ? count : `${filtered.length} of ${count}`)
          + (discogsSync.message ? ` · ${discogsSync.message.replace(/\. Tap to .*/, '')}` : '')}>
        <button onClick={() => setMenuOpen(o => !o)} aria-label="Add records" aria-expanded={menuOpen}
          style={{ ...roundButton(true, border, fg, accent), width: 44, height: 44, borderRadius: 22, fontSize: 22 }}>+</button>
        {menuOpen && (
          <MobileAddMenu sync={discogsSync} onOpenImport={onOpenImport} onAddRecord={onAddRecord}
            onClose={() => setMenuOpen(false)} />
        )}
      </LibraryHeader>

      <MobileSearchFilter search={search} setSearch={setSearch}
        placeholder="Search"
        sortBy={sortBy} setSortBy={setSortBy}
        genre={genre} setGenre={setGenre} genres={availableGenres}
        fg={fg} soft={soft} border={border} />

    </>
  );
  if (page === 'dig') return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flexShrink: 0, padding: '0 18px' }}>{top}</div>
      <MobileDig records={filtered}
        renderOpen={(r, onClose) => <MobileRecordGrid key={r.id} records={[r]} openId={r.id} onClose={onClose} {...grid} />} />
    </div>
  );
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px var(--bar-room)' }}>
      {top}
      {daily && genre === 'All' && <DailyRow record={daily} onOpen={onOpenDaily} />}
      <MobileRecordGrid records={filtered} openId={openId} {...grid} />
    </div>
  );
}

// BPM and key with the energy circles below, in Library and in a set. Tapping it
// steps the energy 1 to 5, then back to not set.
function MobileTrackNumbers({ track, onSetEnergy }) {
  const v = track.energy >= 1 && track.energy <= 5 ? Math.round(track.energy) : 0;
  const color = v <= 2 ? '#00BF5A' : v === 3 ? '#F5B400' : '#D3163A'; // as EnergyMeter
  return (
    <button onClick={() => onSetEnergy(v === 5 ? 0 : v + 1)}
      aria-label={`${track.bpm != null ? `${track.bpm} BPM` : 'No BPM'}${track.key ? `, key ${track.key}` : ''}. Energy for ${track.title}: ${v ? `${v} of 5` : 'not set'}`}
      style={{
        minWidth: 64, minHeight: 44, padding: 0, flexShrink: 0, border: 'none', background: 'transparent',
        color: 'inherit', fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation',
        display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center', gap: 6,
        fontVariantNumeric: 'tabular-nums',
      }}>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 6, lineHeight: 1 }}>
        {track.key && <span style={{ fontSize: 12, color: 'var(--dim)' }}>{track.key}</span>}
        {track.bpm != null ? <span style={{ fontSize: 15, fontWeight: 700 }}>{track.bpm}</span>
          : <span style={{ fontSize: 12, color: 'var(--dim)' }}>No BPM</span>}
      </span>
      <span style={{ display: 'flex', gap: 3 }}>
        {[1, 2, 3, 4, 5].map(n => (
          <span key={n} style={{ width: 9, height: 9, borderRadius: 5, boxSizing: 'border-box',
            background: n <= v ? color : 'transparent',
            border: n <= v ? 'none' : '1px solid color-mix(in srgb, currentColor 30%, transparent)' }} />
        ))}
      </span>
    </button>
  );
}

// Rating and actions shown under an open tracklist.
function MobileRecordActions({ record, actions, fg, border }) {
  const [busy, setBusy] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [cratesOpen, setCratesOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const run = async (name, fn) => {
    setBusy(name); setMessage('');
    try { setMessage(await fn()); }
    catch (e) { setMessage(e.message || 'Something went wrong. Try again.'); }
    finally { setBusy(''); }
  };
  const missingBpm = record.tracks.some(t => t.bpm == null);
  const crateCount = actions.crates.filter(c => c.recordIds.includes(record.id)).length;
  const style = {
    flex: 1, minHeight: 44, padding: '0 4px', borderRadius: 8, border: `1px solid ${border}`,
    background: 'transparent', color: fg, fontFamily: 'inherit',
    fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: busy ? 0.6 : 1,
  };
  return (
    <div style={{ paddingTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ flex: 1 }}>
          <TrackRating value={record.rating || 0} size={28}
            onChange={(n) => actions.onRateRecord(record.id, n)} />
        </div>
        <button style={{ ...style, flex: 'none', padding: '0 14px' }} onClick={() => setCratesOpen(true)}>
          {crateCount ? `Crates (${crateCount})` : 'Crates'}
        </button>
        <button style={{ ...style, flex: 'none', width: 44, fontSize: 16 }} aria-label="More actions"
          aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)}>···</button>
      </div>
      {(record.styles?.length > 0 || record.market) && (
        <div style={{ fontSize: 13, lineHeight: 1.5, marginTop: 8 }}>
          {record.styles?.length > 0 && <div>{record.styles.join(', ')}</div>}
          {record.market && <div style={{ color: 'var(--dim)' }}>{marketLine(record)}</div>}
        </div>
      )}
      {moreOpen && <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {record.discogsId != null && (
          <button disabled={!!busy} style={style} onClick={() => run('discogs', async () => {
            await actions.onRefreshDiscogs(record);
            return 'Updated from Discogs';
          })}>{busy === 'discogs' ? 'Refreshing…' : 'Refresh'}</button>
        )}
        {missingBpm && (
          <button disabled={!!busy} style={style} onClick={() => run('bpm', async () => {
            const { hits } = await actions.onRefreshAlbumBpms(record, (done, total) =>
              setMessage(`Checked ${done} of ${total} tracks`));
            return hits ? `BPM found for ${hits} track${hits === 1 ? '' : 's'}` : 'No BPM found';
          })}>{busy === 'bpm' ? 'Finding…' : 'Find BPM'}</button>
        )}
        <button disabled={!!busy} style={style} onClick={() => actions.onEdit(record)}>Edit</button>
      </div>}
      {message && (
        <div aria-live="polite" style={{ fontSize: 11, opacity: 0.6, marginTop: 6 }}>{message}</div>
      )}
      {cratesOpen && (
        <MobileCratePicker record={record} actions={actions} onClose={() => setCratesOpen(false)} />
      )}
    </div>
  );
}

// Tick the crates a record belongs to, or start a new one with it.
function MobileCratePicker({ record, actions, onClose }) {
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 220, padding: 20,
      background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div role="dialog" aria-label={`Crates for ${record.title}`} onClick={(e) => e.stopPropagation()} style={{
        width: 380, maxWidth: '100%', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
        background: 'var(--panel)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px',
          borderBottom: '1px solid var(--border)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Crates</div>
            <div style={{ fontSize: 12, color: 'var(--dim)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.title}</div>
          </div>
          <IconButton onClick={onClose} title="Close">{Icon.X}</IconButton>
        </div>
        <div style={{ overflowY: 'auto', padding: 12 }}>
          {actions.crates.map(c => {
            const has = c.recordIds.includes(record.id);
            return (
              <button key={c.id} aria-pressed={has} style={trackAddRowStyle(has)}
                onClick={() => (has ? actions.onRemoveFromCrate : actions.onAddToCrate)(c.id, record.id)}>
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left', fontSize: 14, fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                <span style={trackAddCheckStyle(has)}>{has ? Icon.Check : Icon.Plus}</span>
              </button>
            );
          })}
          <MobileNameForm placeholder="New crate name" submitLabel="Create"
            onSubmit={(name) => actions.onNewCrate(name, record.id)} />
        </div>
      </div>
    </div>
  );
}

function MobileNameForm({ initial = '', placeholder, submitLabel, onSubmit, onCancel, autoFocus }) {
  const [name, setName] = React.useState(initial);
  const button = {
    height: 44, padding: '0 14px', borderRadius: 8, flexShrink: 0,
    fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  };
  return (
    <form style={{ display: 'flex', gap: 6, margin: '6px 0' }} onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim()) return;
      onSubmit(name.trim());
      setName('');
    }}>
      <input value={name} onChange={e => setName(e.target.value)} autoFocus={autoFocus}
        aria-label={placeholder} placeholder={placeholder} style={{
          flex: 1, minWidth: 0, height: 44, padding: '0 12px', borderRadius: 8, boxSizing: 'border-box',
          background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--fg)',
          fontSize: 16, outline: 'none',
        }} />
      <button type="submit" disabled={!name.trim()} style={{ ...button, border: 'none',
        background: 'var(--accent)', color: 'var(--on-accent)', opacity: name.trim() ? 1 : 0.5 }}>{submitLabel}</button>
      {onCancel && (
        <button type="button" onClick={onCancel} style={{ ...button, background: 'transparent',
          border: '1px solid var(--border)', color: 'var(--fg)' }}>Cancel</button>
      )}
    </form>
  );
}

// "+" adds a track to the set in progress; addTrackIds are the ones already in it.
function MobileRecordGrid({ records, openId = null, onClose, accent, fg, border, addTrackIds, onAddTrack, recordActions }) {
  const [expanded, setExpanded] = React.useState(openId);
  const [noteTid, setNoteTid] = React.useState(null); // track whose note is being written
  // The hint goes away for good after the first swipe.
  const [swipeHint, setSwipeHint] = React.useState(() => !localStorage.getItem('cs-swiped-bpm'));
  const tapBpm = (tid) => {
    localStorage.setItem('cs-swiped-bpm', '1');
    setSwipeHint(false);
    recordActions.onTapBpm(tid);
  };
  // Opening a record brings it to the top. Another one closing above it shifts
  // the list, so first put it back where it was tapped, then glide from there.
  const opening = React.useRef(null); // { card, top }
  const toggle = (id, button) => {
    if (onClose && expanded === id) { onClose(); return; }
    const card = button.parentElement;
    opening.current = expanded === id ? null : { card, top: card.getBoundingClientRect().top };
    setExpanded(expanded === id ? null : id);
  };
  React.useLayoutEffect(() => {
    if (!opening.current) return;
    const { card, top } = opening.current;
    opening.current = null;
    let list = card.parentElement;
    while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
    if (!list) return;
    list.scrollTop += card.getBoundingClientRect().top - top;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({ top: card.getBoundingClientRect().top - list.getBoundingClientRect().top - 4,
      behavior: still ? 'auto' : 'smooth' });
  }, [expanded]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 20 }}>
      {records.map(r => {
        const inCount = r.tracks.filter((_, i) => addTrackIds.has(`${r.id}-${i}`)).length;
        const isOpen = expanded === r.id;
        return (
          <div key={r.id} style={{
            borderRadius: 8, background: 'color-mix(in srgb, var(--fg) 4%, transparent)',
            border: isOpen ? `1px solid ${border}` : '1px solid transparent',
            overflow: 'hidden', transition: 'border-color 0.15s',
          }}>
            <button onClick={e => toggle(r.id, e.currentTarget)} aria-expanded={isOpen}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: 8, background: 'transparent', border: 'none',
                color: fg, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left',
              }}>
              {!onClose && <RecordCover hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image}
                title={r.title} artist={r.artist} size={42}
                style={{ width: 42, height: 42, borderRadius: 3, flexShrink: 0 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</div>
                <div style={{ fontSize: 13, opacity: 0.7, marginTop: 1,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.rating > 0 && `★ ${r.rating} · `}{r.artist} · {r.tracks.length} tracks
                </div>
              </div>
              {inCount > 0 && (
                <span style={{
                  fontSize: 12, fontWeight: 700,
                  padding: '2px 6px', borderRadius: 4,
                  background: 'var(--match)', color: 'var(--on-accent)', flexShrink: 0,
                }}>{inCount} in set</span>
              )}
              <span style={{ opacity: 0.4, fontSize: 11, flexShrink: 0,
                transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▾</span>
            </button>
            {isOpen && (
              <div style={{
                display: 'flex', flexDirection: 'column',
                borderTop: `1px solid ${border}`, padding: '4px 8px 8px',
              }}>
                {swipeHint && (
                  <div style={{ fontSize: 13, color: 'var(--dim)', padding: '8px 4px 4px' }}>
                    Swipe a song left to tap its BPM</div>
                )}
                {r.tracks.map((t, i) => {
                  const tid = `${r.id}-${i}`;
                  const inSet = addTrackIds.has(tid);
                  return (
                    <div key={i} style={{ padding: '0 4px',
                      borderBottom: i < r.tracks.length - 1 ? `1px solid ${border}` : 'none' }}>
                    <SwipeRow label="Tap BPM" onSwipe={() => tapBpm(tid)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                      <button onClick={() => recordActions.onToggleFavorite(r.id, i)} aria-pressed={!!t.fav}
                        aria-label={`${t.n || i + 1}. Favorite ${t.title}`} style={{
                          width: 36, minHeight: 44, margin: '0 -6px 0 -6px', padding: 0, flexShrink: 0,
                          border: 'none', background: 'transparent', color: fg, cursor: 'pointer',
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4,
                          fontSize: 13, fontVariantNumeric: 'tabular-nums', touchAction: 'manipulation',
                        }}>
                        <span style={{ opacity: t.fav ? 1 : 0.7 }}>{t.n || String(i + 1).padStart(2, '0')}</span>
                        {t.fav && <FavoriteHeart />}
                      </button>
                      <button onClick={() => setNoteTid(noteTid === tid ? null : tid)} aria-expanded={noteTid === tid}
                        aria-label={`${t.title}. ${t.note ? `Note: ${t.note}` : 'Add a note'}`} style={{
                          flex: 1, minWidth: 0, minHeight: 44, padding: 0, border: 'none', background: 'transparent',
                          color: fg, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
                        }}>
                        <span style={{ display: 'block', fontSize: 15, fontWeight: 500,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                        <span style={{ display: 'block', fontSize: 13, marginTop: 1, overflowWrap: 'anywhere',
                          opacity: t.note ? 1 : 0.65 }}>{[t.len !== '0:00' && t.len, t.note || 'Add note'].filter(Boolean).join(' · ')}</span>
                      </button>
                      <MobileTrackNumbers track={t}
                        onSetEnergy={(n) => recordActions.onSetTrackEnergy(r.id, i, n)} />
                      <button onClick={(e) => { if (!inSet) dotWave(e.currentTarget, { reach: 70 }); onAddTrack(tid, t.title); }}
                        aria-label={inSet ? `${t.title} is in the set. Choose sets` : `Add ${t.title} to a set`}
                        style={roundButton(inSet, border, fg, 'var(--match)')}>{inSet ? '✓' : '+'}</button>
                    </div>
                    </SwipeRow>
                    {noteTid === tid && recordActions && (
                      <TrackNoteEditor note={t.note} title={t.title} onDone={() => setNoteTid(null)}
                        onSave={(note) => recordActions.onSetTrackNote(r.id, i, note)} style={{ paddingBottom: 10 }} />
                    )}
                    </div>
                  );
                })}
                {recordActions && (
                  <MobileRecordActions record={r} actions={recordActions} fg={fg} border={border} />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────── Calendar (mobile gig list) ───────────

function MobileCalendar({ gigs, savedSets, onAddGig, onUpdateGig, onDeleteGig,
                         accent, fg, soft, border }) {
  const [editing, setEditing] = React.useState(null);
  const inferStatus = gigStatus;

  const upcoming = gigs.filter(g => inferStatus(g) === 'upcoming')
    .sort((a, b) => (a.playedAt || '￿').localeCompare(b.playedAt || '￿'));
  const past = gigs.filter(g => inferStatus(g) === 'played')
    .sort((a, b) => (b.playedAt || '').localeCompare(a.playedAt || ''));

  const startNew = () => setEditing({
    id: `g${Date.now()}`,
    playedAt: '', venue: '', location: '',
    setId: '', notes: '', status: 'upcoming', is_public: false,
  });

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.6 }}>Calendar</div>
          <div style={{
            fontSize: 12, opacity: 0.7,
          }}>{upcoming.length} upcoming · {past.length} past</div>
        </div>
        <button onClick={startNew} style={{
          width: 36, height: 36, borderRadius: 18, border: 'none',
          background: accent, color: 'var(--on-accent)',
          fontSize: 20, fontWeight: 700, cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 0, lineHeight: 1,
        }}>+</button>
      </div>

      {gigs.length === 0 ? (
        <div style={{
          padding: 28, textAlign: 'center', borderRadius: 12,
          border: `1px dashed ${border}`, opacity: 0.7,
        }}>
          <div style={{ fontSize: 13, marginBottom: 6 }}>No gigs yet.</div>
          <div style={{ fontSize: 11, lineHeight: 1.5, opacity: 0.8 }}>
            Tap + to add an upcoming booking or log a past set.
          </div>
        </div>
      ) : (
        <>
          {upcoming.length > 0 && (
            <MobileCalendarSection title="Upcoming" gigs={upcoming}
              savedSets={savedSets}
              onEdit={(g) => setEditing(g)}
              onDelete={(g) => { if (confirm(`Delete "${g.venue || 'this gig'}"?`)) onDeleteGig(g.id); }}
              accent={accent} fg={fg} soft={soft} border={border} />
          )}
          {past.length > 0 && (
            <MobileCalendarSection title="Past" gigs={past}
              savedSets={savedSets}
              onEdit={(g) => setEditing(g)}
              onDelete={(g) => { if (confirm(`Delete "${g.venue || 'this gig'}"?`)) onDeleteGig(g.id); }}
              accent={accent} fg={fg} soft={soft} border={border} />
          )}
        </>
      )}

      {editing && window.GigForm && (
        <window.GigForm gig={editing} savedSets={savedSets}
          onClose={() => setEditing(null)}
          onSave={(g) => {
            const exists = gigs.some(x => x.id === g.id);
            if (exists) onUpdateGig(g); else onAddGig(g);
            setEditing(null);
          }} />
      )}
    </div>
  );
}

function MobileCalendarSection({ title, gigs, savedSets, onEdit, onDelete,
                                  accent, fg, soft, border }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{
        fontSize: 12, opacity: 0.7, marginBottom: 8,
      }}>{title} · {gigs.length}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {gigs.map(g => (
          <MobileGigRow key={g.id} gig={g} savedSets={savedSets}
            onEdit={() => onEdit(g)} onDelete={() => onDelete(g)}
            accent={accent} fg={fg} soft={soft} border={border} />
        ))}
      </div>
    </div>
  );
}

function MobileGigRow({ gig, savedSets, onEdit, onDelete, accent, fg, soft, border }) {
  const linkedSet = gig.setId ? savedSets.find(s => s.id === gig.setId) : null;
  const dateLabel = gig.playedAt ? formatMobileGigDate(gig.playedAt) : '—';
  const today = new Date().toISOString().slice(0, 10);
  const isPast = gig.playedAt && gig.playedAt < today;
  return (
    <button onClick={onEdit} style={{
      width: '100%', display: 'flex', gap: 10, padding: 12,
      borderRadius: 10, background: soft, border: `1px solid ${border}`,
      color: fg, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left',
      opacity: isPast ? 0.78 : 1,
    }}>
      <div style={{ flexShrink: 0, alignSelf: 'flex-start' }}>
        <span style={{
          display: 'inline-block',
          padding: '4px 8px', borderRadius: 999,
          background: isPast ? 'transparent' : accent,
          color: isPast ? fg : '#222222',
          border: isPast ? `1px solid ${border}` : 'none',
          fontSize: 12, fontWeight: 700,
          whiteSpace: 'nowrap',
          opacity: isPast ? 0.7 : 1,
        }}>{dateLabel}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13, fontWeight: 700,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            maxWidth: '100%' }}>{gig.venue || 'Untitled venue'}</div>
          {gig.is_public && (
            <span style={{
              fontSize: 12, fontWeight: 700,
              padding: '1px 5px', borderRadius: 3,
              background: 'var(--match)', color: 'var(--on-accent)',
            }}>Public</span>
          )}
        </div>
        {gig.location && (
          <div style={{ fontSize: 10, opacity: 0.6, marginTop: 1 }}>{gig.location}</div>
        )}
        {linkedSet && (
          <div style={{
            fontSize: 12, opacity: 0.7,
            marginTop: 2,
          }}>Set: {linkedSet.name}</div>
        )}
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDelete(); }}
        title="Delete" style={{
          width: 26, height: 26, borderRadius: 13, padding: 0,
          background: 'transparent', border: `1px solid ${border}`,
          color: fg, cursor: 'pointer', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, lineHeight: 1,
        }}>×</button>
    </button>
  );
}

function formatMobileGigDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// ─────────── Small reusable filter/sort helpers ───────────

function MobileSearchRow({ search, setSearch, placeholder, fg, soft, border }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      height: 44, boxSizing: 'border-box', padding: '0 12px', borderRadius: 8, background: soft,
      border: `1px solid ${border}`, marginBottom: 8,
    }}>
      <span style={{ opacity: 0.5, fontSize: 12 }}>⌕</span>
      <input value={search} onChange={e => setSearch(e.target.value)}
        placeholder={placeholder || 'Search…'}
        style={{
          flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none',
          color: fg, fontSize: 16, fontFamily: 'inherit',
        }} />
    </div>
  );
}

// Search, with sort and genre tucked behind one button.
function MobileSearchFilter({ search, setSearch, placeholder, genre, fg, soft, border, ...filters }) {
  const [open, setOpen] = React.useState(false);
  const filtering = genre !== 'All';
  return (
    <>
      <div style={{ display: 'flex', gap: 6 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <MobileSearchRow search={search} setSearch={setSearch} placeholder={placeholder}
            fg={fg} soft={soft} border={border} />
        </div>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open}
          aria-label={filtering ? `Filter: ${genre.replace(STYLE, '')}` : 'Filter and sort'} style={{
            ...phoneButton, height: 44, maxWidth: 120, flexShrink: 0,
            background: open ? soft : 'transparent', borderColor: filtering ? fg : border,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{filtering ? genre.replace(STYLE, '') : 'Filter'}</button>
      </div>
      {open && <MobileFilterBar genre={genre} {...filters} fg={fg} soft={soft} border={border} />}
    </>
  );
}

// Compact native selects so iOS/Android pops the system picker.
// 16px font keeps iOS from auto-zooming on focus.
// Sits in the genre list, so finding favorites needs no extra button.
const FAVORITES = 'Favorites';
// Styles share that list too. Some are also the name of a genre, so mark them.
const STYLE = 'style:';
const genreOptions = (records) => ['All',
  ...(records.some(r => r.tracks.some(t => t.fav)) ? [FAVORITES] : []),
  ...[...new Set(records.map(r => r.genre).filter(Boolean))].sort(),
  ...[...new Set(records.flatMap(r => r.styles || []))].sort().map(s => STYLE + s)];

function MobileFilterBar({ sortBy, setSortBy, genre, setGenre, genres, fg, soft, border }) {
  const sortOptions = [
    { id: 'recent', label: 'Recent' },
    { id: 'title',  label: 'Title A–Z' },
    { id: 'artist', label: 'Artist A–Z' },
    { id: 'year',   label: 'Year' },
    { id: 'bpm',    label: 'BPM' },
    { id: 'rating', label: 'Rating' },
    { id: 'price',  label: 'Price' },
  ];
  const pillStyle = {
    flex: 1, minWidth: 0,
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '6px 10px', borderRadius: 8, background: soft,
    border: `1px solid ${border}`,
  };
  const labelStyle = {
    fontSize: 12, opacity: 0.7, flexShrink: 0,
  };
  const selectStyle = {
    flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none',
    color: fg, fontSize: 16, fontFamily: 'inherit', fontWeight: 600,
    appearance: 'none', WebkitAppearance: 'none',
  };
  return (
    <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
      <label style={pillStyle}>
        <span style={labelStyle}>Sort</span>
        <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={selectStyle}>
          {sortOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      {genres && genres.length > 1 && (
        <label style={pillStyle}>
          <span style={labelStyle}>Show</span>
          <select value={genre} onChange={e => setGenre(e.target.value)} style={selectStyle}>
            {genres.filter(g => !g.startsWith(STYLE)).map(g => <option key={g} value={g}>{g}</option>)}
            {genres.some(g => g.startsWith(STYLE)) && (
              <optgroup label="Styles">
                {genres.filter(g => g.startsWith(STYLE)).map(g =>
                  <option key={g} value={g}>{g.slice(STYLE.length)}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}
    </div>
  );
}

// Sort bar for the crate-list view (not records — just by crate metadata).
function CrateSortBar({ sortBy, setSortBy, fg, soft, border }) {
  const options = [
    { id: 'recent', label: 'Recent' },
    { id: 'name',   label: 'Name A–Z' },
    { id: 'size',   label: 'Record count' },
  ];
  return (
    <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
      <label style={{
        flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6,
        padding: '6px 10px', borderRadius: 8, background: soft,
        border: `1px solid ${border}`,
      }}>
        <span style={{
          fontSize: 12, opacity: 0.7, flexShrink: 0,
        }}>Sort</span>
        <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={{
          flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none',
          color: fg, fontSize: 16, fontFamily: 'inherit', fontWeight: 600,
          appearance: 'none', WebkitAppearance: 'none',
        }}>
          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}

function filterAndSort(records, { search, genre, sortBy }) {
  const q = (search || '').trim().toLowerCase();
  let out = q ? records.filter(r =>
    r.title.toLowerCase().includes(q) ||
    r.artist.toLowerCase().includes(q) ||
    (r.label || '').toLowerCase().includes(q) ||
    (r.styles || []).some(s => s.toLowerCase().includes(q))
  ) : records;
  if (genre === FAVORITES) out = out.filter(r => r.tracks.some(t => t.fav));
  else if (genre?.startsWith(STYLE)) out = out.filter(r => r.styles?.includes(genre.slice(STYLE.length)));
  else if (genre && genre !== 'All') out = out.filter(r => r.genre === genre);
  if (window.sortRecords && sortBy) out = window.sortRecords(out, sortBy);
  return out;
}

Object.assign(window, { MobileApp });
