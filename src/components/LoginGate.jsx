import { useState } from 'react'
import { Lock } from 'lucide-react'

export default function LoginGate({ owners = ['Vishvender', 'Rahul'], usingDefaultPasscode, onSuccess }) {
  const [selectedOwner, setSelectedOwner] = useState(owners[0] || 'Vishvender')
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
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
      onSuccess(data.owner || selectedOwner)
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
      <form
        onSubmit={submit}
        className="tec-card"
        style={{ width: '100%', maxWidth: 380, overflow: 'hidden' }}
      >
        <div style={{ background: 'var(--deep-teal)', padding: '22px 24px', color: '#FFFFFF' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.6)', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 6 }}>
            THE ENERGY COMPANY
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 700 }}>
            <Lock size={17} color="#8ED0D6" />
            <span>Commercial CRM</span>
          </div>
        </div>

        <div style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--mid)', marginBottom: 5 }}>
              Sign in as
            </label>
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
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--mid)', marginBottom: 5 }}>
              Team Passcode
            </label>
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

          {error && (
            <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--danger)', background: 'var(--danger-light)', padding: '7px 10px', borderRadius: 6 }}>
              {error}
            </div>
          )}

          {usingDefaultPasscode && (
            <div style={{ fontSize: 11.5, color: 'var(--muted)', background: 'var(--canvas)', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)' }}>
              Default dev passcode is <code className="mono">tec2026</code>. Set <code className="mono">CRM_PASSCODE</code> in production.
            </div>
          )}

          <button type="submit" disabled={loading || !passcode} className="tec-btn-primary" style={{ width: '100%', padding: '9px 14px', marginTop: 2 }}>
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </form>
    </div>
  )
}
