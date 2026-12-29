// Sync > Missing BPM: every track without a tempo, tapped in one after another.
// Phone only.

const MISSING_STEP = 60; // rows added per "Show more"

// Tracks without a BPM, in sets first, then the newest records.
function tracksWithoutBpm(records, savedSets) {
  const inSets = new Set((savedSets || []).flatMap(s => s.trackIds));
  const out = [];
  for (const record of records) {
    const rows = record.tracks.map((track, i) => ({ tid: `${record.id}-${i}`, record, track, i }))
      .filter(r => r.track.bpm == null);
    if (rows.length) out.push({ record, rows, inSet: rows.some(r => inSets.has(r.tid)) });
  }
  return out.sort((a, b) => b.inSet - a.inSet || (b.record.addedAt || 0) - (a.record.addedAt || 0))
    .flatMap(g => g.rows.map((r, k) => ({ ...r, first: k === 0 })));
}

// Plays the 30-second preview, to tap along without the record.
function PreviewButton({ tid, artist, title }) {
  const audio = React.useRef(null);
  const [state, setState] = React.useState('idle'); // idle | loading | playing | miss
  const toggle = async () => {
    if (state === 'playing') { audio.current.pause(); setState('idle'); return; }
    setState('loading');
    try {
      const url = await window.iTunesPreview.getPreview(tid, artist, title);
      if (!audio.current) return; // moved on to another track meanwhile
      if (!url) { setState('miss'); return; }
      audio.current.src = url;
      await audio.current.play();
      setState('playing');
    } catch { if (audio.current) setState('miss'); }
  };
  return (
    <>
      <audio ref={audio} preload="none" onEnded={() => setState('idle')} />
      <button onClick={toggle} disabled={state === 'loading' || state === 'miss'} style={{
        ...phoneButton, border: 'none', background: 'var(--soft)',
        display: 'inline-flex', alignItems: 'center', gap: 8, opacity: state === 'miss' ? 0.6 : 1,
      }}>
        {state === 'playing' ? Icon.Pause : Icon.Play}
        {{ idle: 'Play preview', loading: 'Loading…', playing: 'Stop', miss: 'No preview found' }[state]}
      </button>
    </>
  );
}

// The track being tapped, with its preview.
function TappedTrack({ tid, record, track }) {
  const line = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 0 12px' }}>
        <RecordCover {...record.cover} imageUrl={record.cover.image} title={record.title}
          artist={record.artist} size={76} style={{ width: 76, height: 76, borderRadius: 8, flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ ...line, fontSize: 20, fontWeight: 600 }}>{track.title}</div>
          <div style={{ ...line, fontSize: 14, color: 'var(--dim)', marginTop: 3 }}>
            {[track.n, record.artist, record.title].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
      <div><PreviewButton tid={tid} artist={record.artist} title={track.title} /></div>
    </>
  );
}

// Tap one track's BPM on top of Library, which stays as it was underneath.
function TapOneTrack({ tid, record, track, onSave, onClose, accent, fg, darkMode }) {
  const [bpm, setBpm] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const timer = React.useRef(0);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const save = (e) => {
    onSave(Math.round(bpm));
    if (!dotWave(e.currentTarget)) { onClose(); return; }
    setSaving(true);
    timer.current = setTimeout(onClose, WAVE_SWAP_MS);
  };
  return (
    <div role="dialog" aria-label={`Tap the BPM of ${track.title}`} style={{ position: 'absolute', inset: 0, zIndex: 50,
      background: 'var(--bg)', color: 'var(--fg)', display: 'flex', flexDirection: 'column',
      padding: '10px 18px calc(18px + env(safe-area-inset-bottom))',
      animation: saving ? `cs-leave ${WAVE_SWAP_MS}ms ease-in both` : 'cs-enter 320ms ease-out both' }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <button onClick={onClose} style={{ ...phoneButton, border: 'none', background: 'var(--soft)' }}>‹ Library</button>
        <div style={{ flex: 1, textAlign: 'right', fontSize: 13, color: 'var(--dim)' }}>
          {track.bpm != null ? `Now ${track.bpm} BPM` : 'No BPM yet'}</div>
      </div>
      <TappedTrack tid={tid} record={record} track={track} />
      <TapDeck name="" bpm={bpm} onBpm={setBpm} accent={accent} fg={fg} darkMode={darkMode} />
      <button onClick={save} disabled={!bpm || saving} style={{ ...phoneButtonMain, minHeight: 50, marginTop: 12,
        fontSize: 16, flexShrink: 0, opacity: bpm ? 1 : 0.4 }}>
        {bpm ? `Save ${Math.round(bpm)} BPM` : 'Tap in time with the beat'}</button>
    </div>
  );
}

const SWIPE_OPEN = 72; // px to the left that counts as a swipe

// A row that can be swiped left. Up and down still scrolls the list.
function SwipeRow({ label, onSwipe, children }) {
  const [dx, setDx] = React.useState(0);
  const start = React.useRef(null); // { x, y, id, on }
  const swiped = React.useRef(false); // so letting go doesn't press a button
  const end = () => { start.current = null; setDx(0); };
  const ready = dx >= SWIPE_OPEN;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', touchAction: 'pan-y' }}
      onPointerDown={e => {
        swiped.current = false;
        start.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, on: false } : null;
      }}
      onPointerMove={e => {
        const s = start.current;
        if (!s || !e.isPrimary) return;
        const left = s.x - e.clientX;
        if (!s.on) {
          if (Math.abs(e.clientY - s.y) > 10) { start.current = null; return; }
          if (left < 10) return;
          s.on = swiped.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        setDx(Math.max(0, Math.min(left, SWIPE_OPEN + 24)));
      }}
      onPointerUp={() => { const go = start.current?.on && ready; end(); if (go) onSwipe(); }}
      onPointerCancel={end}
      onClickCapture={e => { if (swiped.current) { swiped.current = false; e.preventDefault(); e.stopPropagation(); } }}>
      <div style={{ transform: dx ? `translateX(${-dx}px)` : 'none', transition: dx ? 'none' : 'transform 0.2s ease-out' }}>
        {children}</div>
      <div aria-hidden="true" style={{
        position: 'absolute', top: 4, bottom: 4, right: 0, width: Math.max(0, dx - 8), overflow: 'hidden',
        borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap',
        fontSize: 13, fontWeight: 600, transition: dx ? 'background 0.15s' : 'width 0.2s ease-out',
        background: ready ? 'var(--accent)' : 'var(--soft)', color: ready ? 'var(--on-accent)' : 'var(--fg)',
      }}>{label}</div>
    </div>
  );
}

function MissingBpm({ records, savedSets, onSetTrackBpm, onClose, accent, fg, darkMode }) {
  const missing = React.useMemo(() => tracksWithoutBpm(records, savedSets), [records, savedSets]);
  const [limit, setLimit] = React.useState(MISSING_STEP);
  const [tid, setTid] = React.useState(null); // the track being tapped
  const [bpm, setBpm] = React.useState(null);
  const [saved, setSaved] = React.useState('');
  const at = missing.findIndex(m => m.tid === tid);
  // While a save plays out, the track just saved stays on screen for a moment.
  const [leaving, setLeaving] = React.useState(null);
  const [arrived, setArrived] = React.useState(false); // came in behind a wave
  const swap = React.useRef(0);
  React.useEffect(() => () => clearTimeout(swap.current), []);
  const now = leaving || missing[at];
  const go = (row) => { setBpm(null); setArrived(false); setTid(row ? row.tid : null); };
  // The one after this, or back to the first that was skipped.
  const next = missing.length > 1 ? missing[(at + 1) % missing.length] : null;
  const save = (e) => {
    onSetTrackBpm(now.record.id, now.i, Math.round(bpm));
    const finish = () => {
      setLeaving(null);
      setSaved(`${now.track.title} is now ${Math.round(bpm)} BPM`);
      go(next);
      setArrived(true);
    };
    if (!dotWave(e.currentTarget)) { finish(); return; }
    setLeaving(now);
    setArrived(true);
    swap.current = setTimeout(finish, WAVE_SWAP_MS);
  };
  const motion = leaving ? `cs-leave ${WAVE_SWAP_MS}ms ease-in both` : arrived ? 'cs-enter 420ms ease-out both' : 'none';
  const line = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

  if (now) return (
    <div key={now.tid} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', animation: motion }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button onClick={() => go(null)} style={{ ...phoneButton, border: 'none', background: 'var(--soft)' }}>‹ List</button>
        <div aria-live="polite" style={{ ...line, flex: 1, textAlign: 'right', fontSize: 13, color: 'var(--dim)' }}>
          {saved || `${missing.length} left`}</div>
      </div>
      <TappedTrack key={now.tid} tid={now.tid} record={now.record} track={now.track} />
      <TapDeck key={`deck-${now.tid}`} name="" bpm={bpm} onBpm={setBpm} accent={accent} fg={fg} darkMode={darkMode} />
      <div style={{ display: 'flex', gap: 10, paddingTop: 12 }}>
        <button onClick={() => go(next)} disabled={!!leaving} style={{ ...phoneButton, minHeight: 50, border: 'none', background: 'var(--soft)' }}>
          Skip</button>
        <button onClick={save} disabled={!bpm || !!leaving} style={{ ...phoneButtonMain, minHeight: 50, flex: 1, fontSize: 16,
          opacity: bpm ? 1 : 0.4 }}>
          {!bpm ? 'Tap in time with the beat' : `Save ${Math.round(bpm)}${next ? ' and next' : ''}`}</button>
      </div>
    </div>
  );

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      <button onClick={onClose} style={{ ...phoneButton, border: 'none', background: 'var(--soft)' }}>‹ Sync</button>
      <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.6, marginTop: 14 }}>Missing BPM</div>
      <div aria-live="polite" style={{ fontSize: 13, color: 'var(--dim)', margin: '4px 0 14px' }}>
        {missing.length ? `${plural(missing.length, 'track')}, the ones in your sets first` : 'All your tracks have a BPM'}</div>
      {missing.length > 0 && (
        <button onClick={() => { setSaved(''); go(missing[0]); }} style={{ ...phoneButtonMain, width: '100%', minHeight: 50, marginBottom: 8 }}>
          Start tapping</button>
      )}
      {missing.slice(0, limit).map(m => (
        <React.Fragment key={m.tid}>
          {m.first && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0 8px' }}>
              <RecordCover {...m.record.cover} imageUrl={m.record.cover.image} title={m.record.title}
                artist={m.record.artist} size={44} style={{ width: 44, height: 44, borderRadius: 6, flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ ...line, fontSize: 15, fontWeight: 600 }}>{m.record.title}</div>
                <div style={{ ...line, fontSize: 13, color: 'var(--dim)', marginTop: 2 }}>{m.record.artist}</div>
              </div>
            </div>
          )}
          <button onClick={() => { setSaved(''); go(m); }} style={{ ...trackAddRowStyle(false), minHeight: 44 }}>
            <span style={{ fontSize: 12, color: 'var(--dim)', minWidth: 22 }}>{m.track.n}</span>
            <span style={{ ...line, flex: 1, fontSize: 14, fontWeight: 500 }}>{m.track.title}</span>
          </button>
        </React.Fragment>
      ))}
      {missing.length > limit && (
        <button onClick={() => setLimit(n => n + MISSING_STEP)} style={{ ...phoneButton, width: '100%', marginTop: 8,
          border: 'none', background: 'var(--soft)' }}>Show more</button>
      )}
    </div>
  );
}
