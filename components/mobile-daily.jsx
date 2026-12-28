// Record of the day: one record that isn't in any set. The same all day and on
// every device, because it only depends on the date and the library.

function dailyRecords(records, savedSets, now = new Date()) {
  const used = new Set(savedSets.flatMap(s => s.trackIds || []).map(tid => splitTrackId(tid)[0]));
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
  const unused = records.filter(r => !used.has(r.id));
  const older = unused.filter(r => !(r.addedAt > monthAgo));
  const pool = older.length ? older : unused.length ? unused : records;
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const hash = (text) => { // FNV-1a, then mixed so similar ids spread out
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
  };
  return pool.map(r => [hash(`${r.id}|${day}`), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

function DailyRow({ record, onOpen }) {
  return (
    <button onClick={onOpen} style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: 8, marginBottom: 12,
      border: 'none', borderRadius: 8, background: 'var(--accent)', color: 'var(--on-accent)',
      fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
    }}>
      <RecordCover hue={record.cover.hue} shape={record.cover.shape} imageUrl={record.cover.image}
        title={record.title} artist={record.artist} size={42}
        style={{ width: 42, height: 42, borderRadius: 3, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12 }}>Record of the day</span>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{record.title}</span>
      </span>
      <span style={{ fontSize: 18, paddingRight: 6 }}>›</span>
    </button>
  );
}

function MobileDaily({ records, savedSets, onSeeTracks, onClose }) {
  const [list] = React.useState(() => dailyRecords(records, savedSets));
  const [i, setI] = React.useState(0);
  const r = list[i % list.length];
  const since = r.addedAt > 1e11
    ? new Date(r.addedAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : null;
  const inSet = savedSets.some(s => (s.trackIds || []).some(tid => splitTrackId(tid)[0] === r.id));
  return (
    <div role="dialog" aria-label="Record of the day" style={{ position: 'absolute', inset: 0, zIndex: 50,
      background: 'var(--bg)', color: 'var(--fg)', display: 'flex', flexDirection: 'column',
      overflowY: 'auto', padding: '10px 18px calc(18px + env(safe-area-inset-bottom))' }}>
      <BackHeader onBack={onClose} title={i % list.length ? 'Another one' : 'Record of the day'} fg="var(--fg)" border="var(--border)" />
      <div style={{ margin: 'auto 0' }}>
        <div style={{ width: 'min(100%, 52vh)', margin: '0 auto' }}>
          <RecordCover key={r.id} hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image}
            title={r.title} artist={r.artist} size={354}
            style={{ width: '100%', height: 'auto', aspectRatio: '1', borderRadius: 8,
              boxShadow: '0 18px 40px rgba(0,0,0,0.35)' }} />
        </div>
        <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: -0.8, lineHeight: 1.1, marginTop: 28,
          overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>{r.title}</div>
        <div style={{ fontSize: 16, marginTop: 6 }}>{r.artist}{r.year ? `, ${r.year}` : ''}</div>
        <div style={{ fontSize: 13, color: 'var(--dim)', marginTop: 6 }}>
          {[since && `Yours since ${since}.`, !inSet && 'Not in any set yet.'].filter(Boolean).join(' ')}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 20, flexShrink: 0 }}>
        <button onClick={() => onSeeTracks(r)} style={{ ...phoneButtonMain, flex: 1 }}>See tracks</button>
        {list.length > 1 && <button onClick={() => setI(n => n + 1)} style={{ ...phoneButton, flex: 1 }}>Another one</button>}
      </div>
    </div>
  );
}
