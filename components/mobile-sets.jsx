// Sets on the phone: list, editor, and choosing which set "+" adds to.
// There is no separate builder here. Every edit goes straight to the set.

const NO_TRACKS = [];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Track ids → [{ tid, record, track }], skipping records no longer owned.
function resolveTracks(trackIds, records) {
  const byId = new Map(records.map(r => [r.id, r]));
  return (trackIds || []).map(tid => {
    const cut = tid.lastIndexOf('-');
    const record = byId.get(tid.slice(0, cut));
    const track = record?.tracks[Number(tid.slice(cut + 1))];
    return track ? { tid, record, track } : null;
  }).filter(Boolean);
}

function setSummary(queue) {
  const minutes = queue.reduce((sum, { track }) => {
    const [m, s] = (track.len || '').split(':').map(Number);
    return sum + (m || 0) + (s || 0) / 60;
  }, 0);
  const tracks = plural(queue.length, 'track');
  return minutes >= 1 ? `${tracks} · ${Math.round(minutes)} min` : tracks;
}

// Moves one track next to another. Works on the full id list, so tracks that
// can't be shown keep their place.
function moveTrack(trackIds, tid, targetTid) {
  const from = trackIds.indexOf(tid), to = trackIds.indexOf(targetTid);
  if (from < 0 || to < 0 || from === to) return trackIds;
  const next = trackIds.filter((_, i) => i !== from);
  next.splice(to, 0, tid);
  return next;
}

const phoneButton = {
  minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'transparent', color: 'var(--fg)', fontFamily: 'inherit',
  fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const phoneButtonMain = {
  ...phoneButton, border: 'none', background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700,
};

function MobileSetsHub({ savedSets, records, webDraft, onSaveWebDraft, onCreateSet, onOpenSet }) {
  const [naming, setNaming] = React.useState(false);
  const row = {
    width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: 10,
    borderRadius: 10, background: 'var(--hover)', border: 'none',
    color: 'var(--fg)', fontFamily: 'inherit', textAlign: 'left',
  };
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: -0.6 }}>Sets</div>
        {!naming && <button onClick={() => setNaming(true)} style={phoneButtonMain}>New set</button>}
      </div>
      {naming && (
        <MobileNameForm autoFocus placeholder="Set name" submitLabel="Create"
          onSubmit={onCreateSet} onCancel={() => setNaming(false)} />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {webDraft && (
          <div style={{ ...row, background: 'transparent', border: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{webDraft.name}</div>
              <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 2 }}>
                {setSummary(webDraft.queue)}, not saved yet</div>
            </div>
            <button onClick={onSaveWebDraft} style={phoneButton}>Save as set</button>
          </div>
        )}
        {savedSets.length === 0 && !webDraft && !naming && (
          <div style={{ padding: '20px 0', fontSize: 14, lineHeight: 1.5, color: 'var(--dim)' }}>
            No sets yet. Make one here, or tap + on a track in the Library.
          </div>
        )}
        {[...savedSets].reverse().map(s => {
          const queue = resolveTracks(s.trackIds, records);
          const first = queue[0]?.record;
          return (
            <button key={s.id} onClick={() => onOpenSet(s.id)} style={{ ...row, cursor: 'pointer' }}>
              {first ? (
                <RecordCover hue={first.cover.hue} shape={first.cover.shape} imageUrl={first.cover.image}
                  title={first.title} artist={first.artist} size={48}
                  style={{ width: 48, height: 48, borderRadius: 4, flexShrink: 0 }} />
              ) : (
                <div style={{ width: 48, height: 48, borderRadius: 4, flexShrink: 0,
                  border: '1px solid var(--border)', boxSizing: 'border-box' }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
                <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 2 }}>{setSummary(queue)}</div>
              </div>
              <span style={{ opacity: 0.4, fontSize: 16 }}>›</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MobileSetPage({ savedSet, records, onBack, onRename, onDelete, onChange, onAddTracks, onPlay }) {
  const queue = resolveTracks(savedSet.trackIds, records);
  const gigs = [...(savedSet.gigs || (savedSet.gig ? [savedSet.gig] : []))]
    .sort((a, b) => (b.playedAt || '').localeCompare(a.playedAt || ''));
  const [name, setName] = React.useState(savedSet.name);
  const saveName = () => {
    const next = name.trim();
    if (!next) setName(savedSet.name);
    else if (next !== savedSet.name) onRename(next);
  };
  return (
    <div data-scroll style={{ flex: 1, overflowY: 'auto', padding: '0 18px 20px' }}>
      <BackHeader onBack={onBack} title="Sets" fg="var(--fg)" border="var(--border)" />
      <input value={name} onChange={e => setName(e.target.value)} onBlur={saveName}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="cs-title-input" aria-label="Set name" style={{
          width: '100%', boxSizing: 'border-box', padding: '4px 0', background: 'transparent',
          border: 'none', borderBottom: '1px solid var(--border)', borderRadius: 0, outline: 'none',
          color: 'var(--fg)', fontFamily: 'inherit', fontSize: 24, fontWeight: 700, letterSpacing: -0.5,
        }} />
      <div style={{ fontSize: 13, color: 'var(--dim)', margin: '8px 0 14px' }}>{setSummary(queue)}</div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
        <button onClick={onAddTracks} style={{ ...phoneButtonMain, flex: 1 }}>Add tracks</button>
        <button onClick={onPlay} disabled={!queue.length}
          style={{ ...phoneButton, flex: 1, opacity: queue.length ? 1 : 0.4 }}>Play in Gig</button>
      </div>

      <MobileSetTracks queue={queue}
        onMove={(tid, target) => onChange(moveTrack(savedSet.trackIds, tid, target), 'Order changed')}
        onRemove={({ tid, track }) =>
          onChange(savedSet.trackIds.filter(x => x !== tid), `Removed ${track.title}`)} />

      {gigs.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Played at</div>
          {gigs.map(g => (
            <div key={g.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span>{g.venue || 'Untitled venue'}</span>
                <span style={{ color: 'var(--dim)' }}>{g.playedAt || 'No date'}</span>
              </div>
              {g.notes && <div style={{ color: 'var(--dim)', marginTop: 2 }}>{g.notes}</div>}
            </div>
          ))}
        </div>
      )}

      <button onClick={() => {
        if (confirm(`Delete the set "${savedSet.name}"? The records stay in your library.`)) onDelete();
      }} style={{ ...phoneButton, marginTop: 22, border: 'none', padding: 0, color: 'var(--dim)' }}>
        Delete set</button>
    </div>
  );
}

const TRACK_ROW = 64; // height plus gap, so a drag distance maps to a position

function MobileSetTracks({ queue, onMove, onRemove }) {
  const [drag, setDrag] = React.useState(null); // { from, to, dy }
  const active = React.useRef(null);
  React.useEffect(() => () => active.current?.stop(), []);

  const startDrag = (e, from) => {
    if (active.current) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const scroller = handle.closest('[data-scroll]');
    const startY = e.clientY, startScroll = scroller.scrollTop;
    let y = startY, frame, to = from;
    handle.setPointerCapture(e.pointerId);
    const tick = () => {
      // Near the top or bottom edge, scroll so long sets can be crossed.
      const box = scroller.getBoundingClientRect();
      if (y < box.top + 70) scroller.scrollTop -= 7;
      else if (y > box.bottom - 70) scroller.scrollTop += 7;
      const dy = y - startY + scroller.scrollTop - startScroll;
      to = Math.max(0, Math.min(queue.length - 1, from + Math.round(dy / TRACK_ROW)));
      setDrag({ from, to, dy });
      frame = requestAnimationFrame(tick);
    };
    const onPointerMove = (ev) => { y = ev.clientY; };
    const stop = () => {
      cancelAnimationFrame(frame);
      handle.removeEventListener('pointermove', onPointerMove);
      handle.removeEventListener('pointerup', drop);
      handle.removeEventListener('pointercancel', stop);
      active.current = null;
      setDrag(null);
    };
    const drop = () => { stop(); if (to !== from) onMove(queue[from].tid, queue[to].tid); };
    handle.addEventListener('pointermove', onPointerMove);
    handle.addEventListener('pointerup', drop);
    handle.addEventListener('pointercancel', stop);
    active.current = { stop };
    tick();
  };
  const onKey = (e, i) => {
    const target = queue[e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1];
    if (target) { e.preventDefault(); onMove(queue[i].tid, target.tid); }
  };
  const shift = (i) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -TRACK_ROW;
    if (i < drag.from && i >= drag.to) return TRACK_ROW;
    return 0;
  };
  const iconButton = {
    width: 40, height: 44, padding: 0, border: 'none', background: 'transparent', color: 'var(--dim)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer',
  };
  return queue.map((item, i) => {
    const { record: r, track: t } = item;
    const lifted = drag?.from === i;
    return (
      <div key={item.tid} data-track={item.tid} style={{
        height: TRACK_ROW - 6, marginBottom: 6, boxSizing: 'border-box', paddingLeft: 8,
        display: 'flex', alignItems: 'center', gap: 10, borderRadius: 8,
        background: lifted ? 'var(--panel)' : 'var(--hover)', position: 'relative', zIndex: lifted ? 2 : 0,
        boxShadow: lifted ? '0 8px 24px rgba(0,0,0,0.25)' : 'none',
        transform: `translateY(${shift(i)}px)`, transition: drag && !lifted ? 'transform 0.15s' : 'none',
      }}>
        <RecordCover hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image}
          title={r.title} artist={r.artist} size={42}
          style={{ width: 42, height: 42, borderRadius: 3, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
          <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 1,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.artist}</div>
        </div>
        <TrackNumbers track={t} />
        <div style={{ display: 'flex' }}>
          <button onClick={() => onRemove(item)} aria-label={`Remove ${t.title}`} style={iconButton}>{Icon.X}</button>
          <button onPointerDown={e => startDrag(e, i)} onKeyDown={e => onKey(e, i)}
            onContextMenu={e => e.preventDefault()}
            aria-label={`Move ${t.title}. Drag, or use the arrow keys`}
            style={{ ...iconButton, touchAction: 'none', cursor: 'grab',
              WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
            <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round"><path d="M2 5.5h12M2 10.5h12" /></svg>
          </button>
        </div>
      </div>
    );
  });
}

function TrackNumbers({ track }) {
  return (
    <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
      {track.bpm != null && <div style={{ fontSize: 15, fontWeight: 700 }}>{track.bpm}</div>}
      {(track.key || track.bpm == null) && (
        <div style={{ fontSize: 12, color: 'var(--dim)' }}>{track.key || 'No BPM'}</div>)}
    </div>
  );
}

// Choose a set, or name a new one.
function MobileSetPicker({ title, subtitle, savedSets, records, selectedId, onPick, onCreate, onClose }) {
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 220, padding: 20, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} style={{
        width: 380, maxWidth: '100%', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
        background: 'var(--panel)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px 8px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 12, color: 'var(--dim)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</div>}
          </div>
          <IconButton size={40} onClick={onClose} title="Close">{Icon.X}</IconButton>
        </div>
        <div style={{ overflowY: 'auto', padding: '4px 12px 12px' }}>
          {onCreate && (
            <MobileNameForm placeholder="New set name" submitLabel="Create" onSubmit={onCreate} />
          )}
          {[...savedSets].reverse().map(s => (
            <button key={s.id} aria-pressed={s.id === selectedId} onClick={() => onPick(s.id)}
              style={{ ...trackAddRowStyle(s.id === selectedId), minHeight: 48 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
              <span style={{ fontSize: 12, color: 'var(--dim)', flexShrink: 0 }}>
                {setSummary(resolveTracks(s.trackIds, records))}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// Sits above the tab bar while "+" is adding to a set.
function AddingToBar({ savedSet, records, onSwitch, onDone }) {
  return (
    <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 18px',
      borderTop: '1px solid var(--border)' }}>
      <button onClick={onSwitch} aria-label={`Adding to ${savedSet.name}. Switch set`} style={{
        flex: 1, minWidth: 0, minHeight: 44, padding: 0, border: 'none', background: 'transparent',
        color: 'var(--fg)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
        <div style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Adding to <b>{savedSet.name}</b> <span style={{ opacity: 0.5, fontSize: 10 }}>▼</span></div>
        <div style={{ fontSize: 12, color: 'var(--dim)' }}>{setSummary(resolveTracks(savedSet.trackIds, records))}</div>
      </button>
      <button onClick={onDone} style={phoneButton}>Done</button>
    </div>
  );
}

function UndoBar({ text, onUndo }) {
  return (
    <div role="status" style={{
      position: 'absolute', left: 18, right: 18, bottom: '100%', marginBottom: 10, zIndex: 40,
      display: 'flex', alignItems: 'center', gap: 10, padding: '4px 4px 4px 14px', borderRadius: 8,
      background: '#0E0C0A', color: '#F4EFE6', border: '1px solid rgba(244,239,230,0.2)', fontSize: 14 }}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
      <button onClick={onUndo} style={{ ...phoneButton, border: 'none', color: 'inherit', fontWeight: 700 }}>Undo</button>
    </div>
  );
}
