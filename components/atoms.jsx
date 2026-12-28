// Shared atoms & helpers for Collector Studio

function Tag({ children, color, onClick, active = false, size = 'md' }) {
  const pad = size === 'sm' ? '3px 8px' : '5px 12px';
  const fs = size === 'sm' ? 10 : 11;
  return (
    <span onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: pad, borderRadius: 999,
      fontSize: fs + 1, fontWeight: 500,
      background: active ? (color || 'var(--accent)') : 'var(--soft)',
      color: active ? 'var(--on-accent)' : (color || 'var(--fg)'),
      border: '1px solid transparent',
      cursor: onClick ? 'pointer' : 'default',
      whiteSpace: 'nowrap',
      transition: 'all 0.15s ease',
    }}>{children}</span>
  );
}

// Light or dark. Remembered per device, so the phone can be dark in a club
// while the computer stays light.
function ThemeSwitch({ theme, onChange, height = 32, style }) {
  return (
    <div role="group" aria-label="Look" style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 10,
      background: 'var(--soft)', ...style }}>
      {[['light', 'Light', Icon.Sun], ['dark', 'Dark', Icon.Moon]].map(([id, label, icon]) => (
        <button key={id} aria-pressed={theme === id} onClick={() => onChange(id)} style={{
          flex: 1, height, padding: '0 12px', border: 'none', borderRadius: 8, cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
          background: theme !== id ? 'transparent' : id === 'dark' ? 'color-mix(in srgb, var(--fg) 18%, transparent)' : 'var(--panel)',
          color: theme === id ? 'var(--fg)' : 'var(--dim)', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
        }}>{icon}{label}</button>
      ))}
    </div>
  );
}

function KeyBadge({ k, size = 14 }) {
  const isMinor = k && k.endsWith('A');
  const empty = !k;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      minWidth: size * 2, height: size * 1.6,
      padding: '0 6px',
      fontWeight: 700, fontSize: size * 0.8,
      borderRadius: 4,
      background: empty ? 'var(--border)' : (isMinor ? 'oklch(0.72 0.16 55)' : 'oklch(0.72 0.14 210)'),
      color: empty ? 'var(--dim)' : '#222222',
    }}>{k || '—'}</span>
  );
}

function BpmBadge({ bpm, size = 14 }) {
  const empty = bpm == null;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'baseline', gap: 2,
      fontWeight: 700, fontVariantNumeric: 'tabular-nums',
      fontSize: size, color: empty ? 'var(--dim)' : 'var(--fg)',
    }}>
      {empty ? '—' : bpm}<span style={{ fontSize: Math.max(10, size * 0.6), opacity: 0.6, fontWeight: 400 }}>BPM</span>
    </span>
  );
}

function EnergyDots({ level, size = 6 }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
      {Array.from({ length: 10 }).map((_, i) => (
        <span key={i} style={{
          width: size, height: size, borderRadius: '50%',
          background: i < level ? 'var(--accent)' : 'var(--border)',
        }} />
      ))}
    </span>
  );
}

function Waveform({ seed = 1, height = 40, width = 200, progress = 0, color }) {
  // Deterministic pseudo-random waveform
  const bars = 80;
  const data = React.useMemo(() => {
    let s = seed * 9301 + 49297;
    return Array.from({ length: bars }).map((_, i) => {
      s = (s * 9301 + 49297) % 233280;
      const r = s / 233280;
      const envelope = Math.sin((i / bars) * Math.PI) * 0.6 + 0.4;
      return 0.3 + r * 0.7 * envelope;
    });
  }, [seed]);
  const c = color || 'var(--fg)';
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {data.map((v, i) => {
        const x = (i / bars) * width;
        const h = v * height * 0.9;
        const played = i / bars < progress;
        return (
          <rect key={i} x={x} y={(height - h) / 2} width={width / bars - 1} height={h}
            fill={played ? 'var(--accent)' : c} opacity={played ? 1 : 0.35} />
        );
      })}
    </svg>
  );
}

function IconButton({ children, onClick, active = false, title, size = 32 }) {
  return (
    <button onClick={onClick} title={title} style={{
      width: size, height: size, border: '1px solid var(--border)',
      borderRadius: size / 2, background: active ? 'var(--accent)' : 'transparent',
      color: active ? 'var(--on-accent)' : 'var(--fg)',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      cursor: 'pointer', padding: 0, flexShrink: 0,
      transition: 'all 0.15s ease',
    }}>{children}</button>
  );
}

// Lucide-style icons
const Icon = {
  Sun: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>,
  Moon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>,
  Search: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>,
  Sliders: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>,
  Down: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>,
  Play: <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>,
  Pause: <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>,
  Plus: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>,
  Check: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>,
  Download: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>,
  Grid: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
  Stack: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16M4 10h16"/><rect x="4" y="15" width="16" height="5"/></svg>,
  List: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>,
  Stack: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>,
  X: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  Drag: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>,
  Disc: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>,
  Deck: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="12" r="3"/><path d="M15 8h3M15 12h3M15 16h3"/></svg>,
  Dig: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M5 18l2-9h10l2 9M8 9V5a4 4 0 018 0v4"/></svg>,
  Share: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>,
  Heart: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>,
  Settings: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>,
  Spotify: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M7 10c3-1 7-1 10 1M7.5 13c2.5-0.8 5.5-0.8 8 0.7M8 15.8c2-0.6 4.5-0.6 6.5 0.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round"/></svg>,
  Discogs: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>,
  Arrow: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>,
  Mobile: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>,
  User: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  Tap: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="6" r="4.5"/><circle cx="12" cy="18" r="4.5"/></svg>,
  Calendar: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/></svg>,
};

// Camelot harmonic distance: 0 = same key, 1 = adjacent on wheel or relative
// major/minor, 2+ = further / clashing. Null keys get a neutral penalty so
// records with unknown keys aren't ranked as "perfectly harmonic".
function camelotDistance(a, b) {
  if (!a || !b) return 3;
  const parse = (k) => {
    const m = String(k).trim().match(/^(\d{1,2})([AB])$/i);
    if (!m) return null;
    return { n: parseInt(m[1], 10), ab: m[2].toUpperCase() };
  };
  const pa = parse(a), pb = parse(b);
  if (!pa || !pb) return 3;
  if (pa.n === pb.n && pa.ab === pb.ab) return 0;
  // Relative major/minor: same number, different letter
  if (pa.n === pb.n) return 1;
  // Circle distance (1..12 wrap)
  let d = Math.abs(pa.n - pb.n);
  if (d > 6) d = 12 - d;
  // Same letter family gets lower penalty than cross-family jumps
  return pa.ab === pb.ab ? d : d + 1;
}

// Milliseconds → "m:ss". Returns null for non-positive / non-finite input so
// callers can detect "no duration available" rather than showing "0:00".
function formatLenMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

Object.assign(window, { ThemeSwitch, Tag, KeyBadge, BpmBadge, EnergyDots, Waveform, IconButton, Icon, camelotDistance, formatLenMs });
