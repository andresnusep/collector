// React error boundary. Wraps the whole app at the index.html mount point so
// a single thrown error in any component shows a friendly retry UI instead of
// a blank page. Class component because hooks can't trap render errors.

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    // Surface to the console so the user can copy-paste a stack into a bug
    // report. We don't ship a remote error sink yet — that's a Bucket-4 item.
    console.error('[ErrorBoundary]', error, info && info.componentStack);
    // Self-heal: if the error came from localStorage being full ("The quota
    // has been exceeded"), drop the disposable caches immediately so the
    // next try has room to write. The user still sees the screen — but the
    // Try again / Reload buttons will succeed instead of looping.
    const msg = String(error && error.message || error).toLowerCase();
    if (msg.includes('quota') || msg.includes('exceeded')) {
      try {
        localStorage.removeItem('cs-itunes-cache');
        localStorage.removeItem('cs-itunes-cache-v');
      } catch {}
    }
  }
  reset = () => {
    this.setState({ error: null });
  };
  reload = () => {
    try { window.location.reload(); } catch {}
  };
  // Nuke localStorage and reload. Last-resort recovery for a wedged session.
  // Cloud sync repopulates the collection / sets / gigs on next hydration, so
  // no real data is lost — only the local cache.
  reset_storage = () => {
    if (!window.confirm('Clear local cache and reload? Your cloud data is safe.')) return;
    try {
      const keep = new Set(['cs-discogs-token', 'cs-discogs-user']);
      const toDrop = []; // cs-ob-* are edits that haven't reached the cloud yet
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && !keep.has(k) && !k.startsWith('cs-ob-')) toDrop.push(k);
      }
      toDrop.forEach(k => { try { localStorage.removeItem(k); } catch {} });
    } catch {}
    try { window.location.reload(); } catch {}
  };
  render() {
    if (!this.state.error) return this.props.children;
    const msg = String(this.state.error && this.state.error.message || this.state.error);
    return (
      <div style={{
        minHeight: '100vh', width: '100vw', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: 24,
        background: '#222222', color: '#F1F1F1',
        fontFamily: 'Space Grotesk, -apple-system, system-ui, sans-serif',
      }}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          <div style={{
            fontFamily: 'JetBrains Mono, monospace', fontSize: 10, letterSpacing: 2,
            textTransform: 'uppercase', color: 'rgba(241,241,241,0.55)', marginBottom: 14,
          }}>Something went wrong</div>
          <div style={{
            fontSize: 28, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.15,
            marginBottom: 14,
          }}>The app hit an unexpected error.</div>
          <div style={{
            fontFamily: 'JetBrains Mono, monospace', fontSize: 11,
            color: 'rgba(241,241,241,0.55)', wordBreak: 'break-word',
            padding: '10px 12px', borderRadius: 6,
            background: 'rgba(241,241,241,0.05)',
            border: '1px solid rgba(241,241,241,0.1)',
            marginBottom: 18,
          }}>{msg}</div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={this.reset} style={btnSecondary}>Try again</button>
            <button onClick={this.reload} style={btnPrimary}>Reload app</button>
          </div>
          <button onClick={this.reset_storage} style={{
            ...btnSecondary, marginTop: 14, borderColor: 'transparent',
            color: 'rgba(241,241,241,0.45)', fontSize: 10,
          }}>Clear local cache & reload</button>
        </div>
      </div>
    );
  }
}

const btnPrimary = {
  padding: '10px 18px', borderRadius: 6, border: 'none',
  background: '#F36526', color: '#222222',
  fontFamily: 'inherit', fontSize: 11, fontWeight: 700,
  letterSpacing: 1, textTransform: 'uppercase', cursor: 'pointer',
};
const btnSecondary = {
  padding: '10px 18px', borderRadius: 6, color: '#F1F1F1',
  background: 'transparent', border: '1px solid rgba(241,241,241,0.2)',
  fontFamily: 'inherit', fontSize: 11, fontWeight: 700,
  letterSpacing: 1, textTransform: 'uppercase', cursor: 'pointer',
};

window.ErrorBoundary = ErrorBoundary;
