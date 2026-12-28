// Supabase auth — sign-in gate with email + Google.

const SUPABASE_URL = 'https://iqnqwweukbcjgyspqbyg.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlxbnF3d2V1a2Jjamd5c3BxYnlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY3MTk2OTUsImV4cCI6MjA5MjI5NTY5NX0.pMXw1RAOF-PPQ-6iMW22gfIQiIPJfFtnYozrkyJ-2QQ';
window.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;

// Links in emails come back with their result in the address. Read it before
// the client does, because it clears it.
const authReturn = (() => {
  const back = new URLSearchParams(window.location.hash.slice(1));
  const failed = back.has('error');
  if (failed) window.history.replaceState(null, '', window.location.pathname);
  return {
    recovery: back.get('type') === 'recovery' && back.has('access_token'),
    error: !failed ? '' : back.get('error_code') === 'otp_expired'
      ? 'That link is old or was already used. Ask for a new one.' : "That didn't work. Try again.",
  };
})();

const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

function useSession() {
  const [session, setSession] = React.useState(undefined); // undefined = loading, null = signed out
  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return session;
}

function AuthPage({ tweaks, children }) {
  return (
    <div className={`app ${tweaks?.theme || 'dark'}`} style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg)', color: 'var(--fg)', padding: 20,
    }}>
      <div style={{ width: '100%', maxWidth: 360 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          {/* Full wordmark logo. The PNG has its own internal padding, so no
              extra margin needed. Capped width keeps it readable on phones. */}
          <picture>
            <source srcSet="kollectorlogo.webp?v=4" type="image/webp" />
            <img src="kollectorlogo.png?v=4" alt="Kollector Studio"
              className="brand-logo"
              style={{ maxWidth: 220, width: '60%', height: 'auto', display: 'block',
                margin: '0 auto' }} />
          </picture>
          <div style={{
            fontFamily: 'inherit', fontSize: 12,
            color: 'var(--dim)', marginTop: 10,
          }}>For vinyl DJs</div>
        </div>
        {children}
      </div>
    </div>
  );
}

function AuthNote({ error, children }) {
  if (!children) return null;
  return (
    <div role={error ? 'alert' : 'status'} style={{
      marginTop: 12, padding: 12, borderRadius: 10, fontSize: 13, lineHeight: 1.45,
      background: error ? 'color-mix(in srgb, var(--danger) 12%, transparent)' : 'var(--soft)',
      color: error ? 'var(--danger)' : 'var(--fg)',
    }}>{children}</div>
  );
}

const MIN_PASSWORD = 8;

// Shown after the link in a "forgot password" email, which also signs in.
function NewPasswordScreen({ tweaks, email, onDone }) {
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const save = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    const { error } = await supabase.auth.updateUser({ password }).catch(error => ({ error }));
    setBusy(false);
    if (error) setError(error.message || String(error)); else onDone();
  };
  return (
    <AuthPage tweaks={tweaks}>
      <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: -0.4, marginBottom: 4 }}>New password</div>
      <div style={{ fontSize: 13, color: 'var(--dim)', marginBottom: 14 }}>For {email}</div>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input type="email" value={email || ''} readOnly hidden autoComplete="username" />
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoFocus
          required minLength={MIN_PASSWORD} autoComplete="new-password"
          aria-label="New password" placeholder={`At least ${MIN_PASSWORD} characters`} style={authInputStyle} />
        <button type="submit" disabled={busy} style={authSubmitStyle(busy)}>{busy ? '…' : 'Save password'}</button>
      </form>
      <AuthNote error>{error}</AuthNote>
    </AuthPage>
  );
}

// True from opening such a link until the new password is saved.
function useRecovery() {
  const [recovery, setRecovery] = React.useState(authReturn.recovery);
  return [recovery, () => { authReturn.recovery = false; setRecovery(false); }];
}

function SignInScreen({ tweaks }) {
  const [mode, setModeOnly] = React.useState('signin'); // signin | signup | forgot
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState(authReturn.error);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const setMode = (m) => { setModeOnly(m); setError(''); setMessage(''); };

  const handleEmail = async (e) => {
    e.preventDefault();
    setError(''); setMessage(''); setBusy(true);
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMode('signin');
        setMessage('Account created. Check your email to confirm, then sign in.');
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/` });
        if (error) throw error;
        // Doesn't say whether the account exists: that is nobody else's business.
        setMessage(`If ${email} has an account, a link to choose a new password is on its way.`);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(''); setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname },
      });
      if (error) throw error;
    } catch (err) {
      setError(err.message || String(err));
      setBusy(false);
    }
  };

  return (
    <AuthPage tweaks={tweaks}>
        {mode !== 'forgot' ? <>
        <button onClick={handleGoogle} disabled={busy} style={{
          width: '100%', padding: 12, borderRadius: 8, marginBottom: 14,
          background: 'var(--fg)', color: 'var(--bg)', border: 'none',
          fontSize: 13, fontWeight: 600, cursor: busy ? 'default' : 'pointer',
          fontFamily: 'inherit', display: 'flex', alignItems: 'center',
          justifyContent: 'center', gap: 10,
        }}>
          <svg width="16" height="16" viewBox="0 0 48 48">
            <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4C12.955 4 4 12.955 4 24s8.955 20 20 20s20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
            <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4C16.318 4 9.656 8.337 6.306 14.691z"/>
            <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
            <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
          </svg>
          Continue with Google
        </button>

        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14,
          color: 'var(--dim)', fontSize: 12,
          fontFamily: 'inherit',
        }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          or
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        </> : (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: -0.4, marginBottom: 4 }}>Forgot your password?</div>
            <div style={{ fontSize: 13, color: 'var(--dim)', lineHeight: 1.45 }}>We'll email you a link to choose a new one.</div>
          </div>
        )}

        <form onSubmit={handleEmail}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)}
            required placeholder="Email" aria-label="Email" autoComplete="username"
            style={authInputStyle} />
          {mode !== 'forgot' && (
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              required minLength={mode === 'signup' ? MIN_PASSWORD : undefined} aria-label="Password"
              placeholder={mode === 'signup' ? `Password, at least ${MIN_PASSWORD} characters` : 'Password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              style={authInputStyle} />
          )}
          <button type="submit" disabled={busy} style={authSubmitStyle(busy)}>
            {busy ? '…' : { signup: 'Create account', signin: 'Sign in', forgot: 'Send the link' }[mode]}</button>
        </form>

        <AuthNote error>{error}</AuthNote>
        <AuthNote>{message}</AuthNote>

        <div style={{ textAlign: 'center', marginTop: 18, fontSize: 13, color: 'var(--dim)' }}>
          {mode === 'signin' && (
            <div style={{ marginBottom: 12 }}>
              <button onClick={() => setMode('forgot')} style={authLinkStyle}>Forgot your password?</button>
            </div>
          )}
          {mode === 'signin' && "Don't have an account? "}
          {mode === 'signup' && 'Already have an account? '}
          <button onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')} style={authLinkStyle}>
            {{ signin: 'Sign up', signup: 'Sign in', forgot: 'Back to sign in' }[mode]}</button>
        </div>
    </AuthPage>
  );
}

const authLinkStyle = {
  background: 'transparent', border: 'none', color: 'var(--fg)', cursor: 'pointer',
  fontFamily: 'inherit', fontSize: 13, fontWeight: 600, padding: '4px 0', textDecoration: 'underline',
};
const authSubmitStyle = (busy) => ({
  padding: 12, borderRadius: 8, border: 'none', background: 'var(--accent)', color: 'var(--on-accent)',
  fontSize: 13, fontWeight: 600, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit', opacity: busy ? 0.6 : 1,
});

const authInputStyle = {
  width: '100%', padding: '10px 12px', borderRadius: 8,
  background: 'var(--soft)', border: 'none',
  color: 'var(--fg)', fontSize: 13, fontFamily: 'inherit', outline: 'none',
};

async function signOut() {
  await supabase.auth.signOut();
}

// Deletes the account and everything in it, then whatever this device keeps of
// it. Throws, with nothing deleted, when the server says no.
async function deleteAccount(userId, records) {
  const release = Outbox.hold(); // or unsent changes would go up meanwhile
  try {
    await Outbox.settled();
    const { error } = await supabase.rpc('delete_my_account');
    if (error) throw error;
  } catch (e) { release(); throw e; }
  // From here the account is gone: a failure only leaves something behind here.
  const attempt = async (fn) => { try { await fn(); } catch (e) { console.warn('[account] cleanup', e?.message); } };
  await attempt(() => supabase.auth.signOut({ scope: 'local' }));
  await attempt(() => Backups.clear(userId));
  await attempt(() => window.AudioStore.removeRecords(records.map(r => r.id)));
  await attempt(() => {
    for (const k of Object.keys(localStorage)) {
      if (k.includes(userId)) localStorage.removeItem(k);
    }
  });
  window.location.replace('/');
}

Object.assign(window, { supabaseClient: supabase, useSession, useRecovery, SignInScreen, NewPasswordScreen, signOut, deleteAccount });
