// Sets on the phone: list, editor, and choosing which set "+" adds to.
// There is no separate builder here. Every edit goes straight to the set.

const NO_TRACKS = [];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// 'd123-0' → ['d123', 0]
function splitTrackId(tid) {
  const cut = tid.lastIndexOf('-');
  return [tid.slice(0, cut), Number(tid.slice(cut + 1))];
}

// Tracks marked as a good mix with this one. A pair is stored on either record.
function mixPartners(records, tid) {
  const [id, index] = splitTrackId(tid);
  const out = new Set();
  for (const r of records) {
    if (!r.mixes) continue;
    if (r.id === id) (r.mixes[index] || []).forEach(other => out.add(other));
    for (const [i, list] of Object.entries(r.mixes)) if (list.includes(tid)) out.add(`${r.id}-${i}`);
  }
  return [...out];
}

// Track ids → [{ tid, record, track }], skipping records no longer owned.
function resolveTracks(trackIds, records) {
  const byId = new Map(records.map(r => [r.id, r]));
  return (trackIds || []).map(tid => {
    const [id, index] = splitTrackId(tid);
    const record = byId.get(id);
    const track = record?.tracks[index];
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

function MobileSetPage({ savedSet, records, onBack, onRename, onDelete, onChange, onAddTracks, onPlay, onPack, onSetEnergy }) {
  const [packing, setPacking] = React.useState(false);
  const queue = resolveTracks(savedSet.trackIds, records);
  const gigs = [...(savedSet.gigs || (savedSet.gig ? [savedSet.gig] : []))]
    .sort((a, b) => (b.playedAt || '').localeCompare(a.playedAt || ''));
  const [name, setName] = React.useState(savedSet.name);
  const saveName = () => {
    const next = name.trim();
    if (!next) setName(savedSet.name);
    else if (next !== savedSet.name) onRename(next);
  };
  const toPack = recordsToPack(queue);
  const packedCount = toPack.filter(({ record }) => savedSet.packed?.includes(record.id)).length;
  if (packing) return (
    <MobilePackingList name={savedSet.name} items={toPack} packed={savedSet.packed || NO_TRACKS}
      onChange={onPack} onBack={() => setPacking(false)} />
  );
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
      {toPack.length > 0 && (
        <button onClick={() => setPacking(true)} style={{ ...phoneButton, width: '100%', marginBottom: 14,
          display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, textAlign: 'left' }}>Packing list</span>
          <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--dim)' }}>
            {packedCount === toPack.length ? 'All packed' : packedCount ? `${packedCount} of ${toPack.length} packed`
              : plural(toPack.length, 'record')}</span>
          <span style={{ opacity: 0.4, fontSize: 16 }}>›</span>
        </button>
      )}

      <SetShape queue={queue} />
      <MobileSetTracks queue={queue} onSetEnergy={onSetEnergy}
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

// The records behind a set, each once, with the tracks used from it. By artist,
// the order you'd look for them on a shelf.
function recordsToPack(queue) {
  const byId = new Map();
  for (const { record, track } of queue) {
    if (!byId.has(record.id)) byId.set(record.id, { record, tracks: [] });
    byId.get(record.id).tracks.push(track);
  }
  return [...byId.values()].sort((a, b) =>
    a.record.artist.localeCompare(b.record.artist) || a.record.title.localeCompare(b.record.title));
}

function MobilePackingList({ name, items, packed, onChange, onBack }) {
  const done = items.filter(({ record }) => packed.includes(record.id)).length;
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '0 18px 20px' }}>
      <BackHeader onBack={onBack} title={name} fg="var(--fg)" border="var(--border)" />
      <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: -0.5 }}>Packing list</div>
      <div aria-live="polite" style={{ fontSize: 13, color: 'var(--dim)', margin: '4px 0 10px' }}>
        {done === items.length ? `All ${plural(items.length, 'record')} packed` : `${done} of ${plural(items.length, 'record')} packed`}</div>
      <div style={{ height: 8, borderRadius: 4, background: 'var(--hover)', marginBottom: 14 }}>
        <div style={{ height: '100%', width: `${(done / items.length) * 100}%`, borderRadius: 4,
          background: 'var(--accent)', transition: 'width 0.2s' }} />
      </div>
      {items.map(({ record: r, tracks }) => {
        const on = packed.includes(r.id);
        return (
          <button key={r.id} role="checkbox" aria-checked={on} aria-label={`${r.title}, ${r.artist}`}
            onClick={() => onChange(on ? packed.filter(id => id !== r.id) : [...packed, r.id])} style={{
              width: '100%', minHeight: 72, padding: '8px 0', display: 'flex', alignItems: 'center', gap: 12,
              border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent',
              color: 'var(--fg)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
            }}>
            <span style={{ display: 'flex', flex: 1, minWidth: 0, alignItems: 'center', gap: 12, opacity: on ? 0.45 : 1 }}>
              <RecordCover hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image}
                title={r.title} artist={r.artist} size={56}
                style={{ width: 56, height: 56, borderRadius: 4, flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                {[[r.title, 14, 600], [r.artist, 12, 400], [`For ${tracks.map(t => t.n || t.title).join(', ')}`, 12, 400]]
                  .map(([text, fontSize, fontWeight], i) => (
                    <span key={i} style={{ display: 'block', fontSize, fontWeight, marginTop: i ? 1 : 0,
                      color: i ? 'var(--dim)' : 'inherit',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
                  ))}
              </span>
            </span>
            <span style={{ ...trackAddCheckStyle(on), width: 32, height: 32, borderRadius: 16 }}>{on && Icon.Check}</span>
          </button>
        );
      })}
      {done > 0 && (
        <button onClick={() => onChange([])} style={{ ...phoneButton, marginTop: 14, border: 'none', padding: 0,
          color: 'var(--dim)' }}>Untick all</button>
      )}
    </div>
  );
}

// Marks a favorite track. Outlined because yellow alone vanishes on cream. `inline` sits at the start of a line of text.
function FavoriteHeart({ inline }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="var(--accent)" stroke="#0E0C0A" strokeWidth="1.5"
      strokeLinejoin="round" role={inline ? 'img' : undefined}
      aria-label={inline ? 'Favorite' : undefined} aria-hidden={inline ? undefined : true}
      style={inline && { verticalAlign: '-2px', marginRight: 5 }}>
      <path d="M12 21.2 3.2 12.4a5.5 5.5 0 0 1 7.8-7.8l1 1 1-1a5.5 5.5 0 0 1 7.8 7.8z" /></svg>
  );
}

const TRACK_ROW = 64; // height plus gap, so a drag distance maps to a position

function MobileSetTracks({ queue, onMove, onRemove, onSetEnergy }) {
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
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t.fav && <FavoriteHeart inline />}{r.artist}</div>
        </div>
        <MobileTrackNumbers track={t} onSetEnergy={(n) => onSetEnergy(item.tid, n)} />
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

// How far to move the pitch fader so this track matches the playing BPM.
function PitchNumbers({ track, playingBpm }) {
  if (track.bpm == null || playingBpm == null) return <TrackNumbers track={track} />;
  const pct = pitchToMatch(track.bpm, playingBpm);
  const size = Math.abs(pct).toFixed(1);
  const far = Math.abs(pct) > PITCH_RANGE;
  return (
    <div style={{ textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: far ? 'var(--dim)' : 'inherit' }}>
        {far ? 'Too far' : size === '0.0' ? '0%' : `${pct > 0 ? '+' : '−'}${size}%`}</div>
      <div style={{ fontSize: 12, color: 'var(--dim)' }}>{track.bpm}{track.key && ` · ${track.key}`}</div>
    </div>
  );
}

// Choose a set, or name a new one.
// With `trackId` it's a checklist instead: the sets that track is in, any number.
function MobileSetPicker({ title, subtitle, savedSets, records, selectedId, trackId, onPick, onCreate, onClose }) {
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
          {[...savedSets].reverse().map(s => {
            const on = trackId ? s.trackIds.includes(trackId) : s.id === selectedId;
            return (
            <button key={s.id} aria-pressed={on} onClick={() => onPick(s.id)}
              style={{ ...trackAddRowStyle(on), minHeight: 48 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
              <span style={{ fontSize: 12, color: 'var(--dim)', flexShrink: 0 }}>
                {setSummary(resolveTracks(s.trackIds, records))}</span>
              {trackId && <span style={trackAddCheckStyle(on)}>{on && Icon.Check}</span>}
            </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function UndoBar({ text, action = 'Undo', onAction }) {
  return (
    <div role="status" style={{
      position: 'absolute', left: 18, right: 18, bottom: '100%', marginBottom: 10, zIndex: 40,
      display: 'flex', alignItems: 'center', gap: 10, padding: '4px 4px 4px 14px', borderRadius: 8,
      background: '#0E0C0A', color: '#F4EFE6', border: '1px solid rgba(244,239,230,0.2)', fontSize: 14 }}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
      <button onClick={onAction} style={{ ...phoneButton, border: 'none', color: 'inherit', fontWeight: 700 }}>{action}</button>
    </div>
  );
}
