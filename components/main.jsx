// App root: routing, theme, per-user storage, access gate.

// Hash + pathname router. Resolves three things in priority order:
//   1. /#u/{user_id} — legacy hash route, kept for backwards compat with old
//      shared links.
//   2. /{slug} — pathname route. Reaches the SPA via the 404.html redirect
//      trick on GitHub Pages (see 404.html and the early script in <head>).
//      Reserved words still resolve as profile attempts; they just have no
//      claimed profile so PublicProfilePage shows the "not found" panel.
//      That's better UX than dumping into the workspace shell.
//   3. fallthrough = the regular app shell.
// Re-evaluates on hashchange + popstate so back/forward + manual hash edits
// + programmatic navigation all stay in sync.
function useHashRoute() {
  const parse = () => {
    const hashMatch = (window.location.hash || '').match(/^#u\/([^/?]+)/);
    if (hashMatch) {
      return { kind: 'profile', userId: decodeURIComponent(hashMatch[1]) };
    }
    let path = (window.location.pathname || '/').replace(/^\/+|\/+$/g, '');
    if (!path) return { kind: 'app' };
    if (path.includes('/')) return { kind: 'app' }; // multi-segment = not a slug
    // Auto-normalize uppercase paths so /Andres becomes /andres without the
    // user noticing. Slugs are always stored lowercase.
    const lower = path.toLowerCase();
    if (lower !== path) {
      try {
        window.history.replaceState(null, '',
          '/' + lower + window.location.search + window.location.hash);
      } catch {}
      path = lower;
    }
    if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(path)) {
      return { kind: 'profile', slug: path };
    }
    return { kind: 'app' };
  };
  const [route, setRoute] = React.useState(parse);
  React.useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener('hashchange', onChange);
    window.addEventListener('popstate', onChange);
    return () => {
      window.removeEventListener('hashchange', onChange);
      window.removeEventListener('popstate', onChange);
    };
  }, []);
  return route;
}

// MAINTENANCE_MODE and OWNER_EMAIL are set in index.html, so changing them
// needs no build.

// Shown to anyone who signs in with an email that isn't the owner's. We
// reuse the maintenance copy and silently sign them out so their session
// doesn't keep refreshing tokens in the background.
function NonOwnerScreen() {
  React.useEffect(() => { try { signOut(); } catch {} }, []);
  return <MaintenanceScreen />;
}

// Expose so the public-profile route (defined in profile.jsx) can render the
// same "Back soon" screen when a non-owner slug is requested, without
// duplicating the markup.
window.MaintenanceScreen = MaintenanceScreen;

function MaintenanceScreen() {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', textAlign: 'center',
      background: 'var(--bg, #222222)', color: 'var(--fg, #F1F1F1)',
      padding: '40px 24px', gap: 18,
    }}>
      <picture>
        <source srcSet="kollectorlogo.webp?v=4" type="image/webp" />
        <img src="kollectorlogo.png?v=4" alt="Kollector Studio"
          style={{ maxWidth: 160, width: '60%', height: 'auto' }} />
      </picture>
      <div style={{
        fontSize: 14, fontWeight: 600,
        color: 'var(--accent, #F5B400)',
      }}>Back soon</div>
      <div style={{
        fontSize: 13, lineHeight: 1.7, maxWidth: 420, color: 'var(--dim, #8A8A8A)',
      }}>
        Kollector Studio is paused for brief maintenance. Your collection,
        sets and gigs are all safe — nothing has been lost. Check back in a
        little while.
      </div>
      <div style={{
        marginTop: 8, fontSize: 12, color: 'var(--dim, #8A8A8A)',
      }}>For vinyl DJs · v4.0 Beta</div>
    </div>
  );
}

function Root() {
  // Maintenance gate — must come before any hook that could touch Supabase
  // (useSession). MAINTENANCE_MODE is a module constant, so the hook order
  // stays identical across every render: Rules of Hooks are satisfied.
  if (MAINTENANCE_MODE) {
    return (
      <div className="app dark">
        <MaintenanceScreen />
      </div>
    );
  }

  const [tweaks, setTweaks] = React.useState(() => {
    const saved = localStorage.getItem('cs-tweaks');
    if (saved) { try { return { ...TWEAK_DEFAULTS, ...JSON.parse(saved) }; } catch {} }
    return TWEAK_DEFAULTS;
  });
  const [editMode, setEditMode] = React.useState(false);
  const session = useSession();
  const [recovery, endRecovery] = useRecovery();

  // Namespace localStorage per user so friends share a browser without clobbering each other.
  // MUST run synchronously during render (before child state initializers read storage),
  // otherwise reads hit the unprefixed key while writes hit the prefixed one.
  const userId = session?.user?.id || null;
  if (window.__csUserId !== userId) {
    const ns = userId ? `cs-u-${userId}-` : '';
    const keys = ['cs-set', 'cs-records', 'cs-crates', 'cs-saved-sets',
      'cs-current-name', 'cs-profile', 'cs-loaded', 'cs-gigs', 'cs-gig-now',
      'cs-discogs-user', 'cs-discogs-token', 'cs-discogs-currency', 'cs-discogs-synced-at'];
    const proto = Storage.prototype;
    if (!window.__csStorage) {
      const native = { get: proto.getItem, set: proto.setItem, del: proto.removeItem };
      // Earlier versions assigned the wrappers onto localStorage itself. Not
      // every browser honours that, so note whether this one does: it tells
      // the migration below which copy of the data was actually in use.
      const probe = () => {};
      localStorage.setItem = probe;
      const instanceOverrideWorks = localStorage.setItem === probe;
      // Clean up the probe, and the junk entries the old assignments left.
      for (const m of ['getItem', 'setItem', 'removeItem']) {
        delete localStorage[m];
        native.del.call(localStorage, m);
      }
      window.__csStorage = { native, instanceOverrideWorks };
    }
    const { native, instanceOverrideWorks } = window.__csStorage;
    const origGet = (k) => native.get.call(localStorage, k);
    const origSet = (k, v) => native.set.call(localStorage, k, v);
    const origDel = (k) => native.del.call(localStorage, k);
    // Quota-safe writer. A full localStorage (Safari caps at ~5MB) would
    // otherwise throw QuotaExceededError out of a render effect and crash the
    // whole app into the ErrorBoundary ("The quota has been exceeded"). We
    // first drop the disposable iTunes preview cache to free space and retry;
    // if it still won't fit we swallow the error — a stale cache beats a
    // dead app.
    const safeSet = (k, v) => {
      try { origSet(k, v); return true; } catch {}
      try { origDel('cs-itunes-cache'); origSet(k, v); return true; }
      catch { console.warn('[storage] quota exceeded, write dropped:', k); return false; }
    };
    // Patch the prototype, not the instance, so it applies in every browser.
    // sessionStorage shares the prototype and must keep native behaviour.
    const slot = (k) => keys.includes(k) ? ns + k : k;
    proto.getItem = function (k) {
      return this === localStorage ? origGet(slot(k)) : native.get.call(this, k);
    };
    proto.setItem = function (k, v) {
      if (this === localStorage) safeSet(slot(k), v); else native.set.call(this, k, v);
    };
    proto.removeItem = function (k) {
      if (this === localStorage) origDel(slot(k)); else native.del.call(this, k);
    };
    // One-time migration of un-prefixed data into the user's namespace. This
    // MOVES rather than copies: holding the collection twice is what filled
    // the quota. The old value goes first so the new one always has room.
    if (userId) {
      for (const k of keys) {
        const legacy = origGet(k);
        if (legacy == null) continue;
        const current = origGet(ns + k);
        origDel(k);
        if (current != null && instanceOverrideWorks) continue; // stale duplicate
        origDel(ns + k);
        if (!safeSet(ns + k, legacy)) safeSet(k, legacy);
      }
    }
    window.__csUserId = userId;
  }

  React.useEffect(() => {
    localStorage.setItem('cs-tweaks', JSON.stringify(tweaks));
    document.documentElement.style.setProperty('--accent', ACCENTS[tweaks.accent] || tweaks.accent);
    // The browser's own bars, in the color of the page.
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', tweaks.theme === 'light' ? '#F1F1F1' : '#222222');
  }, [tweaks]);

  // Edit mode protocol
  React.useEffect(() => {
    const handler = (e) => {
      if (e.data?.type === '__activate_edit_mode') setEditMode(true);
      else if (e.data?.type === '__deactivate_edit_mode') setEditMode(false);
    };
    window.addEventListener('message', handler);
    window.parent.postMessage({ type: '__edit_mode_available' }, '*');
    return () => window.removeEventListener('message', handler);
  }, []);

  const updateTweak = (patch) => {
    const next = { ...tweaks, ...patch };
    setTweaks(next);
    window.parent.postMessage({ type: '__edit_mode_set_keys', edits: patch }, '*');
  };

  // Hash-based routing for public profiles. /#u/{user_id} is reachable
  // signed-out (RLS allows anon to read public/discoverable rows) and
  // overrides the normal session-gated app shell.
  const route = useHashRoute();

  if (route.kind === 'profile') {
    return (
      <div className={`app ${tweaks.theme}`}>
        <PublicProfilePage
          userId={route.userId} slug={route.slug}
          viewerSession={session}
          onExit={() => {
            // Clear both pathname and hash so we land on the bare app root.
            // Use replaceState so the public URL doesn't pile up in history.
            if (window.location.pathname !== '/' || window.location.hash) {
              window.history.replaceState(null, '', '/');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }} />
      </div>
    );
  }

  if (session === undefined) {
    return (
      <div className={`app ${tweaks.theme}`} style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: 'var(--bg)', color: 'var(--dim)',
        fontSize: 14,
      }}>Loading…</div>
    );
  }
  if (!session) {
    return <SignInScreen tweaks={tweaks} />;
  }
  if (recovery) {
    return <NewPasswordScreen tweaks={tweaks} email={session.user.email} onDone={endRecovery} />;
  }

  // Owner gate — anyone who isn't the configured owner sees the maintenance
  // screen and gets signed out immediately so we don't pay for their auth
  // refreshes or any accidental fetches. Owner passes through unchanged.
  const sessionEmail = (session.user.email || '').toLowerCase();
  if (sessionEmail !== OWNER_EMAIL.toLowerCase()) {
    return (
      <div className={`app ${tweaks.theme}`}>
        <NonOwnerScreen />
      </div>
    );
  }

  return (
    <>
      <CollectorStudio key={session.user.id} tweaks={tweaks} setTweaks={setTweaks}
        user={session.user} onSignOut={signOut} />
      {editMode && (
        <div className="tweaks-panel open">
          <div className="tweaks-header">
            <span>Tweaks</span>
            <span style={{ color: 'var(--accent)' }}>● live</span>
          </div>

          <div className="tweaks-row">
            <span className="tweaks-label">Theme</span>
            <div className="tweaks-seg">
              {['dark', 'light', 'warm'].map(t => (
                <button key={t} className={tweaks.theme === t ? 'active' : ''}
                  onClick={() => updateTweak({ theme: t })}>{t}</button>
              ))}
            </div>
          </div>

          <div className="tweaks-row">
            <span className="tweaks-label">Accent</span>
            <div className="tweaks-accents">
              {Object.entries(ACCENTS).map(([key, hex]) => (
                <button key={key} className={tweaks.accent === key ? 'active' : ''}
                  style={{ background: hex }} onClick={() => updateTweak({ accent: key })} title={key} />
              ))}
            </div>
          </div>

          <div className="tweaks-row">
            <span className="tweaks-label">Collection view</span>
            <div className="tweaks-seg">
              {['grid', 'list', 'dig'].map(v => (
                <button key={v} className={tweaks.viewStyle === v ? 'active' : ''}
                  onClick={() => updateTweak({ viewStyle: v })}>{v}</button>
              ))}
            </div>
          </div>

          <div className="tweaks-row">
            <span className="tweaks-label">Density</span>
            <div className="tweaks-seg">
              {['comfortable', 'compact'].map(d => (
                <button key={d} className={tweaks.density === d ? 'active' : ''}
                  onClick={() => updateTweak({ density: d })}>{d}</button>
              ))}
            </div>
          </div>

          <div className="tweaks-row">
            <span className="tweaks-label">BPM / Key overlays</span>
            <div className="tweaks-seg">
              <button className={tweaks.showOverlays ? 'active' : ''}
                onClick={() => updateTweak({ showOverlays: true })}>Show</button>
              <button className={!tweaks.showOverlays ? 'active' : ''}
                onClick={() => updateTweak({ showOverlays: false })}>Hide</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary><Root /></ErrorBoundary>
);
