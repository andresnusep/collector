// The tempo of a set from first track to last, with each track's energy below.
// Drag or tap along it to read one track.

const SHAPE_HEIGHT = 110;

function SetShape({ queue }) {
  const [picked, setPicked] = React.useState(null);
  const bpms = queue.map(q => q.track.bpm).filter(b => b != null);
  if (queue.length < 2) return null;
  const heading = (note) => (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>Set shape</div>
      <div aria-live="polite" style={{ fontSize: 13, color: 'var(--dim)', marginTop: 2, minHeight: 18,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note}</div>
    </div>
  );
  if (bpms.length < 2) return heading('Shows up when two tracks have a BPM.');

  const low = Math.min(...bpms), high = Math.max(...bpms);
  const span = Math.max(high - low, 12), middle = (low + high) / 2;
  const x = (i) => ((i + 0.5) / queue.length) * 100;
  const y = (bpm) => SHAPE_HEIGHT / 2 - ((bpm - middle) / span) * (SHAPE_HEIGHT - 20);
  const steps = queue.slice(1).map(({ track }, k) => {
    const from = queue[k].track.bpm, to = track.bpm;
    if (from == null || to == null) return null;
    return { i: k + 1, from, to, far: Math.abs(pitchToMatch(to, from)) > PITCH_RANGE };
  }).filter(Boolean);
  const jumps = steps.filter(s => s.far);
  const hasEnergy = queue.some(q => q.track.energy >= 1);
  const missing = queue.length - bpms.length;
  const at = picked != null && picked < queue.length ? picked : null;
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * queue.length);
    setPicked(Math.max(0, Math.min(queue.length - 1, i)));
  };
  const describe = (i) => {
    const t = queue[i].track;
    return [`${i + 1}. ${t.title}`, t.bpm != null ? `${t.bpm} BPM` : 'No BPM',
      t.energy >= 1 && `energy ${t.energy}`].filter(Boolean).join(' · ');
  };
  const summary = [low === high ? `${low} BPM` : `${low} to ${high} BPM`,
    jumps.length && plural(jumps.length, 'big jump'), missing && `${missing} without BPM`].filter(Boolean).join(' · ');
  return (
    <div style={{ marginBottom: 20 }}>
      {heading(at != null ? describe(at) : summary)}
      <div role="slider" tabIndex={0} aria-label="Track in the set" aria-valuemin={1} aria-valuemax={queue.length}
        aria-valuenow={(at ?? 0) + 1} aria-valuetext={describe(at ?? 0)}
        onPointerDown={pick} onPointerMove={e => { if (e.buttons || e.pointerType === 'touch') pick(e); }}
        onKeyDown={e => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by) setPicked(Math.max(0, Math.min(queue.length - 1, at == null ? 0 : at + by)));
        }}
        style={{ position: 'relative', touchAction: 'pan-y', cursor: 'pointer', userSelect: 'none', WebkitUserSelect: 'none' }}>
        {at != null && <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${(at / queue.length) * 100}%`,
          width: `${100 / queue.length}%`, background: 'var(--accent)', borderRadius: 4 }} />}
        <div style={{ position: 'relative', height: SHAPE_HEIGHT }}>
          <svg viewBox={`0 0 100 ${SHAPE_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            {steps.map(s => (
              <line key={s.i} x1={x(s.i - 1)} y1={y(s.from)} x2={x(s.i)} y2={y(s.to)} vectorEffect="non-scaling-stroke"
                stroke={s.far ? '#E74C5C' : 'var(--fg)'} strokeWidth="2" strokeDasharray={s.far ? '5 4' : undefined} />
            ))}
          </svg>
          {queue.map(({ tid, track }, i) => track.bpm != null && (
            <div key={tid} style={{ position: 'absolute', left: `${x(i)}%`, top: y(track.bpm), width: 8, height: 8,
              margin: -4, borderRadius: 4, background: at === i ? '#0E0C0A' : 'var(--fg)' }} />
          ))}
        </div>
        {hasEnergy && (
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', height: 34, marginTop: 6 }}>
            {queue.map(({ tid, track }, i) => (
              <div key={tid} style={{ flex: 1, padding: '0 1px' }}>
                <div style={{ height: (track.energy || 0) * 6, borderRadius: '3px 3px 0 0',
                  background: at === i ? '#0E0C0A' : 'var(--fg)', opacity: at === i ? 1 : 0.25 }} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 8 }}>
        {[`Line is BPM${hasEnergy ? ', bars are energy' : ''}.`,
          jumps.length > 0 && `Dashed red is more than ${PITCH_RANGE}% apart.`].filter(Boolean).join(' ')}</div>
    </div>
  );
}
