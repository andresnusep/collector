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

function MissingBpm({ records, savedSets, onSetTrackBpm, onClose, accent, fg, darkMode }) {
  const missing = React.useMemo(() => tracksWithoutBpm(records, savedSets), [records, savedSets]);
  const [limit, setLimit] = React.useState(MISSING_STEP);
  const [tid, setTid] = React.useState(null); // the track being tapped
  const [bpm, setBpm] = React.useState(null);
  const [saved, setSaved] = React.useState('');
  const at = missing.findIndex(m => m.tid === tid);
  // While a save plays out, the track just saved stays on screen for a moment.
  const [leaving, setLeaving] = React.useState(null);
  const [wave, setWave] = React.useState(null); // { x, y }
  const swap = React.useRef(0);
  React.useEffect(() => () => clearTimeout(swap.current), []);
  const now = leaving || missing[at];
  const go = (row) => { setBpm(null); setTid(row ? row.tid : null); };
  // The one after this, or back to the first that was skipped.
  const next = missing.length > 1 ? missing[(at + 1) % missing.length] : null;
  const save = (e) => {
    onSetTrackBpm(now.record.id, now.i, Math.round(bpm));
    const finish = () => {
      setLeaving(null);
      setSaved(`${now.track.title} is now ${Math.round(bpm)} BPM`);
      go(next);
    };
    if (calmMotion()) { finish(); return; }
    const box = e.currentTarget.getBoundingClientRect();
    setLeaving(now);
    setWave({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    swap.current = setTimeout(finish, WAVE_SWAP_MS);
  };
  const waveLayer = wave && <DotWave key="wave" {...wave} onDone={() => setWave(null)} />;
  const motion = leaving ? `cs-leave ${WAVE_SWAP_MS}ms ease-in both` : wave ? 'cs-enter 420ms ease-out both' : 'none';
  const line = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

  if (now) return (
    <>
    {waveLayer}
    <style>{`
      @keyframes cs-leave { to { opacity: 0; filter: blur(8px) } }
      @keyframes cs-enter { from { opacity: 0; filter: blur(8px) } }
    `}</style>
    <div key={now.tid} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', animation: motion }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button onClick={() => go(null)} style={{ ...phoneButton, border: 'none', background: 'var(--soft)' }}>‹ List</button>
        <div aria-live="polite" style={{ ...line, flex: 1, textAlign: 'right', fontSize: 13, color: 'var(--dim)' }}>
          {saved || `${missing.length} left`}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 0 12px' }}>
        <RecordCover {...now.record.cover} imageUrl={now.record.cover.image} title={now.record.title}
          artist={now.record.artist} size={76} style={{ width: 76, height: 76, borderRadius: 8, flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ ...line, fontSize: 20, fontWeight: 600 }}>{now.track.title}</div>
          <div style={{ ...line, fontSize: 14, color: 'var(--dim)', marginTop: 3 }}>
            {[now.track.n, now.record.artist, now.record.title].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
      <div><PreviewButton key={now.tid} tid={now.tid} artist={now.record.artist} title={now.track.title} /></div>
      <TapDeck key={`deck-${now.tid}`} name="" bpm={bpm} onBpm={setBpm} accent={accent} fg={fg} darkMode={darkMode} />
      <div style={{ display: 'flex', gap: 10, paddingTop: 12 }}>
        <button onClick={() => go(next)} disabled={!!leaving} style={{ ...phoneButton, minHeight: 50, border: 'none', background: 'var(--soft)' }}>
          Skip</button>
        <button onClick={save} disabled={!bpm || !!leaving} style={{ ...phoneButtonMain, minHeight: 50, flex: 1, fontSize: 16,
          opacity: bpm ? 1 : 0.4 }}>
          {!bpm ? 'Tap in time with the beat' : `Save ${Math.round(bpm)}${next ? ' and next' : ''}`}</button>
      </div>
    </div>
    </>
  );

  return (
    <>
    {waveLayer}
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
    </>
  );
}
