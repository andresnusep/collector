// Backups: a copy a day kept on this device, a file to keep elsewhere, and
// going back to either.

const DAILY_COPIES = 14, OTHER_COPIES = 3;
const BACKUP_PARTS = ['records', 'savedSets', 'crates', 'gigs'];

const Backups = (() => {
  let opening = null;
  const open = () => opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('kollector-backups', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('copies');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  });
  // Only plain requests here: a transaction closes when it has nothing to do.
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('copies', mode);
      const req = fn(t.objectStore('copies'));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  };

  // Keys sort by date: `<user>|<ISO time>|<daily or before>`
  const mine = () => IDBKeyRange.bound(`${window.__csUserId}|`, `${window.__csUserId}|\uffff`);
  const parse = (key) => { const [, at, kind] = key.split('|'); return { key, at: new Date(at), kind }; };

  const pack = (data) => ({
    app: 'kollector', version: 1, savedAt: new Date().toISOString(),
    records: data.records, crates: data.crates, gigs: data.gigs,
    savedSets: data.savedSets.map(({ trackSnapshot, ...s }) => s), // rebuilt on save
  });

  const list = async () => (await run('readonly', s => s.getAllKeys(mine()))).map(parse).reverse();

  const keep = async (data, kind) => {
    const copy = pack(data);
    await run('readwrite', s => s.put(copy, `${window.__csUserId}|${copy.savedAt}|${kind}`));
    const same = (await list()).filter(c => c.kind === kind);
    for (const old of same.slice(kind === 'daily' ? DAILY_COPIES : OTHER_COPIES)) {
      await run('readwrite', s => s.delete(old.key));
    }
  };

  return {
    pack, list, keep,
    clear: (user) => run('readwrite', s => s.delete(IDBKeyRange.bound(`${user}|`, `${user}|\uffff`))),
    read: (key) => run('readonly', s => s.get(key)),
    daily: async (data) => {
      const last = (await list()).find(c => c.kind === 'daily');
      if (last?.at.toDateString() === new Date().toDateString()) return;
      await keep(data, 'daily');
    },
  };
})();

// Null when the file isn't a Kollector backup.
function readBackup(text) {
  try {
    const copy = JSON.parse(text);
    const good = copy.app === 'kollector'
      && BACKUP_PARTS.every(p => Array.isArray(copy[p]) && copy[p].every(x => x?.id))
      && copy.records.every(r => Array.isArray(r.tracks) && r.cover)
      && copy.savedSets.every(s => Array.isArray(s.trackIds))
      && copy.crates.every(c => Array.isArray(c.recordIds));
    return good ? copy : null;
  } catch { return null; }
}

// Phones get the share sheet (Save to Files, AirDrop…), computers a download.
async function saveBackupFile(data) {
  const copy = Backups.pack(data);
  const file = new File([JSON.stringify(copy)], `kollector-backup-${copy.savedAt.slice(0, 10)}.json`,
    { type: 'application/json' });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function BackupPanel({ data, onRestore }) {
  const [copies, setCopies] = React.useState([]);
  const [message, setMessage] = React.useState('');
  const fileInput = React.useRef(null);
  const reload = () => Backups.list().then(setCopies, () => {});
  React.useEffect(() => { reload(); }, []);

  const day = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const goBack = async (copy) => {
    if (!copy) { setMessage("That isn't a Kollector backup file"); return; }
    const from = new Date(copy.savedAt);
    if (!confirm(`Go back to ${day(from)}, ${time(from)}?\n\n`
      + `${plural(copy.records.length, 'record')} and ${plural(copy.savedSets.length, 'set')} return to how they were then. `
      + 'Anything you added since stays.')) return;
    try { await Backups.keep(data, 'before'); }
    catch { if (!confirm("Couldn't keep a copy of how things are now. Go back anyway?")) return; }
    onRestore(copy);
    setMessage(`Back to ${day(from)}`);
    reload();
  };

  const button = {
    width: '100%', minHeight: 48, borderRadius: 8, border: '1px solid var(--border)', background: 'transparent',
    color: 'var(--fg)', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer',
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <button onClick={() => saveBackupFile(data)} style={{
        ...button, border: 'none', background: 'var(--accent)', color: 'var(--on-accent)',
      }}>Save a backup file</button>
      <button onClick={() => fileInput.current.click()} style={button}>Open a backup file</button>
      <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Backup file" hidden
        onChange={async (e) => {
          const file = e.target.files[0];
          e.target.value = '';
          if (file) goBack(readBackup(await file.text()));
        }} />
      {message && <div role="status" style={{ fontSize: 13, fontWeight: 600, padding: '4px 0' }}>{message}</div>}

      <div style={{ marginTop: 12, fontSize: 16, fontWeight: 700 }}>Older copies</div>
      <div style={{ fontSize: 13, color: 'var(--dim)', lineHeight: 1.45 }}>
        Made once a day when you open Kollector, and kept on this device only.
      </div>
      {copies.map(c => (
        <button key={c.key} onClick={async () => goBack(await Backups.read(c.key))} style={{
          ...button, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
        }}>
          <span style={{ flex: 1 }}>{day(c.at)}</span>
          <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--dim)' }}>
            {c.kind === 'before' ? `Before going back, ${time(c.at)}` : time(c.at)}
          </span>
        </button>
      ))}
    </div>
  );
}

Object.assign(window, { Backups, BackupPanel });
