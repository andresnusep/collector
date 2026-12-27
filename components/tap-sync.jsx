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

function TapDeck({ name, bpm, onBpm, accent, fg, border }) {
  const taps = React.useRef([]);
  const [pressed, setPressed] = React.useState(false);
  const tap = (time) => {
    const last = taps.current[taps.current.length - 1];
    if (last != null && time - last > TAP_RESTART_MS) taps.current = [];
    taps.current = [...taps.current, time].slice(-TAP_WINDOW);
    onBpm(bpmFromTaps(taps.current));
  };
  const reset = () => { taps.current = []; onBpm(null); };
  const release = () => setPressed(false);
  return (
    <div style={{
      flex: 1, minHeight: 0, position: 'relative',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <button aria-label={`Tap ${name}${bpm ? `, ${Math.round(bpm)} BPM` : ''}`}
        // pointerdown, not click: click only fires on release, which is late.
        onPointerDown={(e) => { setPressed(true); tap(e.timeStamp); }}
        onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(e.timeStamp); }
        }}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          height: 'min(92%, 68vw)', aspectRatio: '1', borderRadius: '50%',
          border: `3px solid ${pressed ? accent : fg}`,
          background: pressed ? accent : 'transparent',
          color: pressed ? '#0E0C0A' : fg,
          fontFamily: 'inherit', cursor: 'pointer', padding: 0,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          transform: pressed ? 'scale(0.97)' : 'none',
          touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent',
        }}>
        <span style={{ fontSize: 20, fontWeight: 600 }}>Tap</span>
        <span style={{
          fontSize: 'min(72px, 10vh)', fontWeight: 700, lineHeight: 1.05, letterSpacing: -2,
          fontVariantNumeric: 'tabular-nums', opacity: bpm ? 1 : 0.25,
        }}>{bpm ? Math.round(bpm) : '–'}</span>
      </button>
      <span style={{ position: 'absolute', right: 0, bottom: 10, fontSize: 14, fontWeight: 600 }}>{name}</span>
      {bpm != null && (
        <button onClick={reset} aria-label={`Reset ${name}`} style={{
          position: 'absolute', left: 0, bottom: 0, height: 40, padding: '0 12px',
          borderRadius: 8, border: `1px solid ${border}`, background: 'transparent',
          color: fg, fontFamily: 'inherit', fontSize: 12, cursor: 'pointer',
        }}>Reset</button>
      )}
    </div>
  );
}

function MobileSync({ bpms, setBpms, accent, fg, border }) {
  const [one, two] = bpms;
  const set = (i) => (value) => setBpms(cur => cur.map((b, j) => j === i ? value : b));
  let hint = 'Tap each deck in time with the beat';
  if (one && two) {
    const pct = pitchToMatch(two, one);
    hint = Math.abs(pct) < 0.1 ? 'Decks match'
      : `Deck 2: ${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}% to match`;
  }
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 18px 12px' }}>
      <TapDeck name="Deck 1" bpm={one} onBpm={set(0)} accent={accent} fg={fg} border={border} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', flexShrink: 0 }}>
        <div style={{ flex: 1, height: 1, background: fg, opacity: 0.3 }} />
        <div aria-live="polite" style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{hint}</div>
        <div style={{ flex: 1, height: 1, background: fg, opacity: 0.3 }} />
      </div>
      <TapDeck name="Deck 2" bpm={two} onBpm={set(1)} accent={accent} fg={fg} border={border} />
    </div>
  );
}

Object.assign(window, { MobileSync, bpmFromTaps, pitchToMatch });
