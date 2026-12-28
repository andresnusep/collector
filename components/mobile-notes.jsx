// Notes on a track ("long intro", "skips at 2:10"). Kept as track.note.

// Saves when you leave the field or it goes away, so moving to the next track
// mid-gig doesn't lose what was typed.
function TrackNoteEditor({ note, title, onSave, onDone, style }) {
  const [text, setText] = React.useState(note || '');
  const latest = React.useRef();
  latest.current = { text: text.trim(), saved: latest.current?.saved ?? (note || ''), onSave };
  const save = () => {
    const l = latest.current;
    if (l.text !== l.saved) { l.saved = l.text; l.onSave(l.text); }
  };
  React.useEffect(() => save, []);
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', ...style }}>
      <textarea autoFocus rows={2} maxLength={200} value={text} onChange={e => setText(e.target.value)}
        onBlur={save} aria-label={`Note for ${title}`} placeholder="Long intro, skips at 2:10…" style={{
          flex: 1, minWidth: 0, boxSizing: 'border-box', padding: 12, borderRadius: 8, resize: 'none',
          border: '1px solid var(--border)', background: 'var(--panel)', color: 'var(--fg)',
          fontFamily: 'inherit', fontSize: 16, lineHeight: 1.3, outline: 'none',
        }} />
      <button onClick={onDone} style={{ ...phoneButtonMain, flexShrink: 0 }}>Done</button>
    </div>
  );
}

// The note in Gig: big enough to read while mixing, tap to change.
function GigNote({ track, onSave }) {
  const [editing, setEditing] = React.useState(false);
  if (editing) return (
    <TrackNoteEditor note={track.note} title={track.title} onSave={onSave}
      onDone={() => setEditing(false)} style={{ marginBottom: 22, flexShrink: 0 }} />
  );
  return (
    <button onClick={() => setEditing(true)} aria-label={track.note ? `Note: ${track.note}. Change it` : undefined} style={{
      display: 'block', width: '100%', minHeight: 44, flexShrink: 0, padding: 0, marginBottom: 22,
      border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
      overflowWrap: 'anywhere', color: track.note ? 'var(--fg)' : 'var(--dim)',
      fontSize: track.note ? 22 : 14, fontWeight: 600, lineHeight: 1.25, letterSpacing: track.note ? -0.4 : 0,
    }}>{track.note || '+ Add a note'}</button>
  );
}
