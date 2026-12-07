import { useState } from 'react'
import { Lock, UserPlus } from 'lucide-react'

export default function LoginGate({ owners = ['Vishvender', 'Rahul'], hasUsers = false, usingDefaultPasscode, onSuccess }) {
  // If no per-user accounts exist yet, default to first-time Admin account setup
  const [mode, setMode] = useState(hasUsers ? 'email' : 'bootstrap')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState(owners[0] || 'Vishvender')
  const [passcode, setPasscode] = useState('')
  const [selectedOwner, setSelectedOwner] = useState(owners[0] || 'Vishvender')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleEmailLogin(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Invalid email or password')
        setLoading(false)
        return
      }
      onSuccess(data)
    } catch {
      setError('Could not reach server. Please try again.')
      setLoading(false)
    }
  }

  async function handleBootstrap(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, passcode })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Setup failed')
        setLoading(false)
        return
      }
      onSuccess(data)
    } catch {
      setError('Could not reach server. Please try again.')
      setLoading(false)
    }
  }

  async function handlePasscodeLogin(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner: selectedOwner, passcode })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Invalid passcode')
        setLoading(false)
        return
      }
      onSuccess(data)
    } catch {
      setError('Could not reach server. Please try again.')
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--canvas)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20
    }}>
      <div className="tec-card" style={{ width: '100%', maxWidth: 400, overflow: 'hidden' }}>
        <div style={{ background: 'var(--deep-teal)', padding: '22px 24px', color: '#FFFFFF' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.6)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6 }}>
            THE ENERGY COMPANY
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 700 }}>
            {mode === 'bootstrap' ? <UserPlus size={17} color="#8ED0D6" /> : <Lock size={17} color="#8ED0D6" />}
            <span>{mode === 'bootstrap' ? 'Create Admin Account' : 'Commercial CRM'}</span>
          </div>
        </div>

        {mode === 'email' && (
          <form onSubmit={handleEmailLogin} style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={lbl}>Work Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@theenergycompany.in"
                autoFocus
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={lbl}>Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            {error && <ErrorBox message={error} />}
            <button type="submit" disabled={loading || !email || !password} className="tec-btn-primary" style={{ width: '100%', padding: '9px 14px', marginTop: 2 }}>
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        )}

        {mode === 'bootstrap' && (
          <form onSubmit={handleBootstrap} style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              Set up your first email login. Once inside, you can add Rahul and new team members in <strong>Settings → Team &amp; Access</strong>.
            </div>
            <div>
              <label style={lbl}>Your Name</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Vishvender"
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={lbl}>Work Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="vishvender@theenergycompany.in"
                autoFocus
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={lbl}>Create Password (min 6 chars)</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Choose a personal password"
                minLength={6}
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={lbl}>Team Passcode (to verify ownership)</label>
              <input
                type="password"
                value={passcode}
                onChange={e => setPasscode(e.target.value)}
                placeholder="Enter CRM_PASSCODE"
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            {error && <ErrorBox message={error} />}
            {usingDefaultPasscode && (
              <div style={{ fontSize: 11.5, color: 'var(--muted)', background: 'var(--canvas)', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)' }}>
                Default dev passcode is <code className="mono">tec2026</code>.
              </div>
            )}
            <button type="submit" disabled={loading || !name || !email || !password || !passcode} className="tec-btn-primary" style={{ width: '100%', padding: '9px 14px', marginTop: 2 }}>
              {loading ? 'Creating account...' : 'Create Admin Account & Sign In'}
            </button>
            <button type="button" onClick={() => { setError(''); setMode('passcode') }} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 12, textAlign: 'center', marginTop: 2 }}>
              Or sign in with team passcode only
            </button>
          </form>
        )}

        {mode === 'passcode' && (
          <form onSubmit={handlePasscodeLogin} style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={lbl}>Sign in as</label>
              <select
                value={selectedOwner}
                onChange={e => setSelectedOwner(e.target.value)}
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              >
                {owners.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Team Passcode</label>
              <input
                type="password"
                value={passcode}
                onChange={e => setPasscode(e.target.value)}
                placeholder="Enter team passcode"
                autoFocus
                required
                className="tec-input"
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            {error && <ErrorBox message={error} />}
            <button type="submit" disabled={loading || !passcode} className="tec-btn-primary" style={{ width: '100%', padding: '9px 14px' }}>
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
            <button type="button" onClick={() => { setError(''); setMode('bootstrap') }} style={{ background: 'none', border: 'none', color: 'var(--tec-teal)', fontSize: 12, fontWeight: 600, textAlign: 'center' }}>
              ← Set up personal email login
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

function ErrorBox({ message }) {
  return (
    <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--danger)', background: 'var(--danger-light)', padding: '7px 10px', borderRadius: 6 }}>
      {message}
    </div>
  )
}

const lbl = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--mid)', marginBottom: 5 }
