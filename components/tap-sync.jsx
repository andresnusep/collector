// Sync — tap along with each deck to read its BPM, and see how far to move
// Deck 2's pitch to match Deck 1. Phone only.

const TAP_RESTART_MS = 2000; // a pause this long means a new song
const TAP_WINDOW = 24;       // recent taps used for the estimate

// Tempo from tap times (ms). Fits a line through beat number → time, which
// evens out sloppy taps far better than averaging gaps. A gap of about two
// beats counts as two, so a missed tap doesn't throw the reading off.
function bpmFromTaps(times) {
  if (times.length < 2) return null;
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  if (!(median > 0)) return null;
  const beats = [0];
  for (const g of gaps) beats.push(beats[beats.length - 1] + Math.max(1, Math.round(g / median)));
  const n = times.length;
  const mb = beats.reduce((a, b) => a + b, 0) / n;
  const mt = times.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (beats[i] - mb) * (times[i] - mt);
    den += (beats[i] - mb) ** 2;
  }
  return 60000 / (num / den);
}

// Percent to move `from` so it matches `to`. Half and double time count as
// the same tempo (70 against 140).
function pitchToMatch(from, to) {
  let ratio = to / from;
  while (ratio > Math.SQRT2) ratio /= 2;
  while (ratio < Math.SQRT1_2) ratio *= 2;
  return (ratio - 1) * 100;
}

const PITCH_RANGE = 8; // ±%, the fader range on most turntables

function TapDeck({ name, bpm, onBpm, onSave, accent, fg, darkMode }) {
  const taps = React.useRef([]);
  const [pressed, setPressed] = React.useState(false);
  const [beat, setBeat] = React.useState(0); // restarts the pulse on every tap
  const tap = (time) => {
    const last = taps.current[taps.current.length - 1];
    if (last != null && time - last > TAP_RESTART_MS) taps.current = [];
    taps.current = [...taps.current, time].slice(-TAP_WINDOW);
    setBeat(b => b + 1);
    onBpm(bpmFromTaps(taps.current));
  };
  const reset = () => { taps.current = []; onBpm(null); };
  const release = () => setPressed(false);
  return (
    <div style={{
      flex: 1, minHeight: 0, position: 'relative',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <button aria-label={`Tap${name && ` ${name}`}${bpm ? `, ${Math.round(bpm)} BPM` : ''}`}
        // pointerdown, not click: click only fires on release, which is late.
        onPointerDown={(e) => { setPressed(true); tap(e.timeStamp); }}
        onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(e.timeStamp); }
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          position: 'relative', height: 'min(94%, 72vw)', aspectRatio: '1',
          borderRadius: '50%', border: 'none', padding: 0,
          background: pressed ? accent : (darkMode ? '#333333' : '#222222'),
          color: pressed ? 'var(--on-accent)' : '#F1F1F1',
          fontFamily: 'inherit', cursor: 'pointer',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          transform: pressed ? 'scale(0.98)' : 'none',
          touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent',
        }}>
        {/* Pulses at the tapped tempo, so you can check it against the music */}
        {bpm && (
          <span key={beat} className="cs-beat-ring" style={{
            borderColor: accent, animationDuration: `${60000 / bpm}ms`,
          }} />
        )}
        {bpm ? (
          <>
            <span style={{ fontSize: 14, opacity: 0.6 }}>Tap</span>
            <span style={{
              fontSize: 'min(84px, 11.5vh)', fontWeight: 700, lineHeight: 1,
              letterSpacing: -3, fontVariantNumeric: 'tabular-nums',
              // optical centring: balances the "Tap" line above
              marginBottom: 14,
            }}>{Math.round(bpm)}</span>
          </>
        ) : (
          <span style={{ fontSize: 28, fontWeight: 600 }}>Tap</span>
        )}
      </button>
      <span style={{ position: 'absolute', left: 0, top: 4, fontSize: 13, opacity: 0.6 }}>{name}</span>
      {bpm != null && onSave && (
        <button onClick={onSave} aria-label={`Save ${name} BPM to a track`} style={{
          position: 'absolute', right: -12, bottom: -9, height: 44, padding: '0 12px',
          border: 'none', background: 'transparent', color: fg,
          fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer',
        }}>Save</button>
      )}
      {bpm != null && (
        <button onClick={reset} aria-label={`Reset${name && ` ${name}`}`} style={{
          position: 'absolute', left: -12, bottom: -9, height: 44, padding: '0 12px',
          border: 'none', background: 'transparent', color: fg, opacity: 0.6,
          fontFamily: 'inherit', fontSize: 13, cursor: 'pointer',
        }}>Reset</button>
      )}
    </div>
  );
}

// The line between the decks doubles as Deck 2's pitch fader: the dot sits
// where the real one should go.
function PitchLine({ pct, message, fg, bg }) {
  const ready = pct != null;
  const matched = ready && Math.abs(pct) < 0.1;
  const clamped = ready ? Math.max(-PITCH_RANGE, Math.min(PITCH_RANGE, pct)) : 0;
  const label = message ? message : !ready ? 'Tap each deck in time with the beat'
    : matched ? 'Decks match'
    : `Deck 2 pitch ${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`;
  return (
    <div style={{ flexShrink: 0, padding: '14px 0 12px', textAlign: 'center' }}>
      <div aria-live="polite" style={{
        fontSize: ready ? 17 : 14, fontWeight: 600, lineHeight: '22px',
        fontVariantNumeric: 'tabular-nums', opacity: ready || message ? 1 : 0.6,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>{label}</div>
      <div aria-hidden="true" style={{ position: 'relative', height: 18, marginTop: 6 }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 8, height: 2, background: fg, opacity: 0.15 }} />
        <div style={{ position: 'absolute', left: 'calc(50% - 1px)', top: 4, width: 2, height: 10, background: fg, opacity: 0.4 }} />
        {ready && (
          <div style={{
            position: 'absolute', top: 0, width: 18, height: 18, boxSizing: 'border-box',
            left: `calc(${(clamped + PITCH_RANGE) / (2 * PITCH_RANGE)} * (100% - 18px))`,
            borderRadius: '50%', background: matched ? 'var(--match)' : fg,
            border: `3px solid ${matched ? fg : bg}`,
            transition: 'left 0.2s ease-out',
          }} />
        )}
      </div>
    </div>
  );
}

// Pick the track a tapped tempo belongs to. The track playing in Gig and the
// one after it lead, then the rest of that set, then the newest records.
// Within those, tracks missing a BPM come first.
function BpmTrackPicker({ bpm, records, setTrackIds, nowTid, nextTid, onPick, onClose }) {
  const [search, setSearch] = React.useState('');
  const rows = React.useMemo(() => {
    const inSet = new Set(setTrackIds);
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const record of records) {
      record.tracks.forEach((track, i) => {
        const text = `${track.title} ${record.title} ${record.artist}`.toLowerCase();
        if (words.every(w => text.includes(w))) {
          const tid = `${record.id}-${i}`;
          out.push({ tid, record, track, i,
            rank: tid === nowTid ? 0 : tid === nextTid ? 1
              : (inSet.has(tid) ? 2 : 4) + (track.bpm == null ? 0 : 1) });
        }
      });
    }
    return out.sort((a, b) => a.rank - b.rank
      || (b.record.addedAt || 0) - (a.record.addedAt || 0)).slice(0, 40);
  }, [records, setTrackIds, nowTid, nextTid, search]);
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 220, padding: 20,
      background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
    }}>
      <div role="dialog" aria-label={`Save ${bpm} BPM`} onClick={(e) => e.stopPropagation()} style={{
        width: 380, maxWidth: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column',
        background: 'var(--panel)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px 10px' }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 700 }}>Save {bpm} BPM to</div>
          <IconButton onClick={onClose} title="Close">{Icon.X}</IconButton>
        </div>
        <input value={search} onChange={e => setSearch(e.target.value)}
          aria-label="Search tracks" placeholder="Search track, record, artist" style={{
            margin: '0 12px 10px', height: 44, padding: '0 12px', borderRadius: 8, flexShrink: 0,
            background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--fg)',
            fontSize: 16, outline: 'none',
          }} />
        <div style={{ overflowY: 'auto', padding: '0 12px 12px' }}>
          {rows.length === 0 && (
            <div style={{ padding: 12, fontSize: 13, color: 'var(--dim)' }}>No tracks found.</div>
          )}
          {rows.map(({ tid, record, track, i }) => (
            <button key={tid} onClick={(e) => { dotWave(e.currentTarget, { reach: 150 }); onPick(record, track, i); }}
              style={tid === nowTid
                ? { ...trackAddRowStyle(false), background: 'var(--accent)', color: 'var(--on-accent)', borderColor: 'transparent' }
                : trackAddRowStyle(false)}>
              <RecordCover hue={record.cover.hue} shape={record.cover.shape} imageUrl={record.cover.image}
                title={record.title} artist={record.artist} size={44}
                style={{ width: 44, height: 44, borderRadius: 4, flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                {(tid === nowTid || tid === nextTid) && (
                  <span style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 2 }}>
                    {tid === nowTid ? 'Playing now' : 'Up next'}</span>
                )}
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{track.title}</span>
                <span style={{ display: 'block', fontSize: 12, color: tid === nowTid ? 'inherit' : 'var(--dim)', marginTop: 2,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {record.artist} · {record.title}</span>
              </span>
              <span style={{ fontSize: 12, color: tid === nowTid ? 'inherit' : 'var(--dim)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                {track.bpm == null ? 'No BPM' : `${track.bpm} BPM`}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MobileSync({ bpms, setBpms, records, savedSets, setTrackIds, nowTid, nextTid, onSetTrackBpm, accent, fg, bg, darkMode }) {
  const [one, two] = bpms;
  const set = (i) => (value) => setBpms(cur => cur.map((b, j) => j === i ? value : b));
  const look = { accent, fg, darkMode };
  const [saving, setSaving] = React.useState(null); // BPM waiting for a track
  const [saved, setSaved] = React.useState('');
  const [missingOpen, setMissingOpen] = React.useState(false);
  const missing = React.useMemo(() => records.reduce((n, r) => n + r.tracks.filter(t => t.bpm == null).length, 0), [records]);
  React.useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(''), 3000);
    return () => clearTimeout(timer);
  }, [saved]);
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 18px var(--bar-room)' }}>
      <style>{`
        .cs-beat-ring { position: absolute; inset: 7px; border-radius: 50%; border: 4px solid;
          pointer-events: none; animation: cs-beat linear infinite; }
        @keyframes cs-beat { 0% { opacity: 1 } 45%, 100% { opacity: 0.12 } }
        @media (prefers-reduced-motion: reduce) { .cs-beat-ring { animation: none; opacity: 0.4 } }
      `}</style>
      {missingOpen ? (
        <MissingBpm records={records} savedSets={savedSets} onSetTrackBpm={onSetTrackBpm}
          onClose={() => setMissingOpen(false)} {...look} />
      ) : <>
      {missing > 0 && (
        <button onClick={() => setMissingOpen(true)} style={{ ...phoneButton, border: 'none', background: 'var(--soft)',
          flexShrink: 0, alignSelf: 'flex-end', marginBottom: 6 }}>Missing BPM · {missing}</button>
      )}
      <TapDeck name="Deck 1" bpm={one} onBpm={set(0)} onSave={() => setSaving(Math.round(one))} {...look} />
      <PitchLine message={saved} pct={one && two ? pitchToMatch(two, one) : null} fg={fg} bg={bg} />
      <TapDeck name="Deck 2" bpm={two} onBpm={set(1)} onSave={() => setSaving(Math.round(two))} {...look} />
      </>}
      {saving != null && (
        <BpmTrackPicker bpm={saving} records={records} setTrackIds={setTrackIds}
          nowTid={nowTid} nextTid={nextTid}
          onClose={() => setSaving(null)}
          onPick={(record, track, i) => {
            onSetTrackBpm(record.id, i, saving);
            setSaved(`${track.title} is now ${saving} BPM`);
            setSaving(null);
          }} />
      )}
    </div>
  );
}

Object.assign(window, { MobileSync, bpmFromTaps, pitchToMatch });
