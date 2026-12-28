// A set from first track to last, one bar per track: its tempo or its energy.
// Tap or drag along it to read one track. A track without a value is a stub.

const SHAPE_HEIGHT = 96;
const SHAPE_VIEWS = {
  bpm: { label: 'BPM', value: (t) => t.bpm || null },
  energy: { label: 'Energy', value: (t) => t.energy || null, max: 5 },
};

function SetShape({ queue }) {
  const [viewId, setViewId] = React.useState('bpm');
  const [picked, setPicked] = React.useState(null);
  const count = (id) => queue.filter(q => SHAPE_VIEWS[id].value(q.track) != null).length;
  const ids = Object.keys(SHAPE_VIEWS).filter(id => count(id) >= 2);
  if (queue.length < 2 || !ids.length) return null;

  const id = ids.includes(viewId) ? viewId : ids[0];
  const view = SHAPE_VIEWS[id];
  const values = queue.map(q => view.value(q.track));
  const known = values.filter(v => v != null);
  const low = Math.min(...known), high = Math.max(...known);
  const missing = values.length - known.length;
  const at = picked != null && picked < queue.length ? picked : null;
  const move = (i) => setPicked(Math.max(0, Math.min(queue.length - 1, i)));
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    move(Math.floor(((e.clientX - box.left) / box.width) * queue.length));
  };
  const reading = (i) => values[i] == null ? `No ${view.label === 'BPM' ? 'BPM' : 'energy'}`
    : id === 'bpm' ? `${values[i]} BPM` : `${values[i]} of 5`;
  const range = low === high ? low : `${low} to ${high}`;
  const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', gap: 16 }}>
        {ids.map(v => (
          <button key={v} aria-pressed={v === id} onClick={() => setViewId(v)} style={{
            minHeight: 44, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
            color: 'var(--fg)', opacity: v === id ? 1 : 0.4, fontFamily: 'inherit', fontSize: 16, fontWeight: 700,
          }}>{SHAPE_VIEWS[v].label}</button>
        ))}
      </div>
      <div role="slider" tabIndex={0} aria-label="Track in the set" aria-valuemin={1} aria-valuemax={queue.length}
        aria-valuenow={(at ?? 0) + 1} aria-valuetext={`${queue[at ?? 0].track.title}, ${reading(at ?? 0)}`}
        onPointerDown={pick} onPointerMove={e => { if (e.buttons || e.pointerType === 'touch') pick(e); }}
        onKeyDown={e => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by) move(at == null ? 0 : at + by);
        }}
        style={{ display: 'flex', alignItems: 'flex-end', height: SHAPE_HEIGHT, outlineOffset: 4,
          touchAction: 'pan-y', cursor: 'pointer', userSelect: 'none', WebkitUserSelect: 'none' }}>
        {queue.map(({ tid }, i) => (
          <div key={tid} style={{ flex: 1, minWidth: 0, padding: queue.length > 60 ? 0 : '0 1px' }}>
            <div style={{ height: values[i] == null ? 3 : (values[i] / (view.max || high)) * SHAPE_HEIGHT,
              borderRadius: values[i] == null ? 0 : '3px 3px 0 0', background: 'var(--fg)',
              opacity: at === i || (at == null && values[i] != null) ? 1 : 0.2 }} />
          </div>
        ))}
      </div>
      <div aria-live="polite" style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 14, lineHeight: '20px' }}>
        {at == null ? (
          <span style={{ color: 'var(--dim)' }}>
            {id === 'bpm' ? `${range} BPM` : `Energy ${range}`}{missing > 0 && `, ${missing} missing`}</span>
        ) : (
          <>
            <span style={{ ...ellipsis, flex: 1, fontWeight: 600 }}>{at + 1}. {queue[at].track.title}</span>
            <span style={{ flexShrink: 0, color: values[at] == null ? 'var(--dim)' : 'inherit',
              fontVariantNumeric: 'tabular-nums' }}>{reading(at)}</span>
          </>
        )}
      </div>
    </div>
  );
}
