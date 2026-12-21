import { useState, useEffect, useContext } from 'react'
import { UserPlus, KeyRound, Trash2, Shield, UserCheck, UserX } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'

export default function TeamAccessPanel() {
  const { currentUser, refresh, showToast } = useContext(AppContext)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'member' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Change own password
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' })
  const [pwMsg, setPwMsg] = useState('')

  // Reset another user's password
  const [resetId, setResetId] = useState(null)
  const [resetPw, setResetPw] = useState('')

  const isAdmin = !currentUser?.role || currentUser.role === 'admin'

  async function loadUsers() {
    setLoading(true)
    try {
      setUsers(await apiFetch('/api/users'))
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadUsers() }, [])

  async function addUser(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const data = await apiFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      })
      setForm({ name: '', email: '', password: '', role: 'member' })
      await loadUsers()
      refresh()
      if (showToast) showToast(`Added ${data.name} (${data.email})`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(u) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !u.active })
      })
      await loadUsers()
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  async function submitReset(id) {
    if (!resetPw || resetPw.length < 6) return
    try {
      await apiFetch(`/api/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: resetPw })
      })
      setResetId(null)
      setResetPw('')
      if (showToast) showToast('Password updated')
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  async function removeUser(u) {
    if (!window.confirm(`Remove ${u.name} (${u.email}) from login access? Their existing leads will stay intact.`)) return
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' })
      await loadUsers()
      if (showToast) showToast(`Removed ${u.name}`)
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  async function changeOwnPassword(e) {
    e.preventDefault()
    setPwMsg('')
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pwForm)
      })
      setPwForm({ currentPassword: '', newPassword: '' })
      setPwMsg('Password updated!')
    } catch (err) {
      setPwMsg(err.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {currentUser?.email && (
        <div style={{ fontSize: 12.5, color: 'var(--mid)', background: 'var(--canvas)', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--border)' }}>
          Signed in as <strong>{currentUser.name}</strong> ({currentUser.email}) · Role: <strong style={{ textTransform: 'capitalize' }}>{currentUser.role}</strong>
        </div>
      )}

      {/* Users list */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>
          Team Accounts ({users.length})
        </div>
        {loading ? (
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Loading team accounts...</div>
        ) : users.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '10px 12px', background: 'var(--canvas)', borderRadius: 6, border: '1px solid var(--border)' }}>
            No personal email accounts added yet. Add yourself, Rahul, and new joiners below.
          </div>
        ) : (
          <div style={{ border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
            {users.map((u, i) => (
              <div
                key={u.id}
                style={{
                  padding: '10px 12px',
                  borderBottom: i < users.length - 1 ? '1px solid var(--border)' : 'none',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
                  background: u.active ? 'var(--surface)' : '#FAFBF9',
                  opacity: u.active ? 1 : 0.65
                }}
              >
                <div style={{ minWidth: 180 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink)' }}>{u.name}</span>
                    {u.role === 'admin' && (
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--tec-teal)', background: 'var(--teal-tint)', padding: '1px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Shield size={10} /> Admin
                      </span>
                    )}
                    {!u.active && (
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-light)', padding: '1px 6px', borderRadius: 4 }}>
                        Disabled
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{u.email}</div>
                </div>

                {isAdmin && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {resetId === u.id ? (
                      <>
                        <input
                          type="password"
                          placeholder="New password (6+ chars)"
                          value={resetPw}
                          onChange={e => setResetPw(e.target.value)}
                          className="tec-input"
                          style={{ width: 165, fontSize: 12, padding: '4px 8px' }}
                        />
                        <button type="button" onClick={() => submitReset(u.id)} className="tec-btn-primary" style={{ padding: '4px 10px', fontSize: 12 }}>Save</button>
                        <button type="button" onClick={() => { setResetId(null); setResetPw('') }} className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 12 }}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => { setResetId(u.id); setResetPw('') }} className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 12 }} title="Reset password">
                          <KeyRound size={12} /> Reset PW
                        </button>
                        {currentUser?.id !== u.id && (
                          <>
                            <button type="button" onClick={() => toggleActive(u)} className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 12 }} title={u.active ? 'Disable access' : 'Re-enable access'}>
                              {u.active ? <><UserX size={12} /> Disable</> : <><UserCheck size={12} /> Enable</>}
                            </button>
                            <button type="button" onClick={() => removeUser(u)} className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 12, color: 'var(--danger)' }} title="Remove account">
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add new team member */}
      {isAdmin && (
        <form onSubmit={addUser} style={{ padding: 14, background: 'var(--canvas)', borderRadius: 6, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserPlus size={14} color="var(--tec-teal)" /> Onboard Team Member
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 10 }}>
            <input
              type="text"
              placeholder="Full name (e.g. Rahul)"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              required
              className="tec-input"
            />
            <input
              type="email"
              placeholder="Work email"
              value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              required
              className="tec-input"
            />
            <input
              type="password"
              placeholder="Temp password (6+ chars)"
              value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              minLength={6}
              required
              className="tec-input"
            />
            <select
              value={form.role}
              onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
              className="tec-input"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {error && <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 8 }}>{error}</div>}
          <button type="submit" disabled={saving} className="tec-btn-primary" style={{ fontSize: 12.5, padding: '6px 14px' }}>
            {saving ? 'Adding...' : 'Add Team Member'}
          </button>
        </form>
      )}

      {/* Change own password */}
      {currentUser?.id && (
        <form onSubmit={changeOwnPassword} style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 8 }}>Change My Password</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="password"
              placeholder="Current password"
              value={pwForm.currentPassword}
              onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value }))}
              required
              className="tec-input"
              style={{ flex: 1, minWidth: 150 }}
            />
            <input
              type="password"
              placeholder="New password (6+ chars)"
              value={pwForm.newPassword}
              onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))}
              minLength={6}
              required
              className="tec-input"
              style={{ flex: 1, minWidth: 150 }}
            />
            <button type="submit" className="tec-btn-secondary">Update Password</button>
          </div>
          {pwMsg && <div style={{ fontSize: 12, marginTop: 6, color: pwMsg === 'Password updated!' ? 'var(--success)' : 'var(--danger)' }}>{pwMsg}</div>}
        </form>
      )}
    </div>
  )
}
