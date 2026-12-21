import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'

export default function IntakeForm() {
  const [form, setForm] = useState({
    company: '', website: '', industry: '',
    contactName: '', contactTitle: '', contactEmail: '', contactPhone: '',
    category: 'ESS', product: '', notes: ''
  })
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    if (!form.company.trim() || !form.contactName.trim()) return
    setError('')
    setSaving(true)
    try {
      const res = await fetch('/api/intake', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || `Submission failed (${res.status}). Please try again.`)
        setSaving(false)
        return
      }
      setSaving(false)
      setSubmitted(true)
    } catch {
      setError('Network error. Please check your connection and try again.')
      setSaving(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--canvas)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="tec-card" style={{ padding: 32, width: '100%', maxWidth: 560 }}>
        <div style={{ marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tec-teal)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>The Energy Company · Commercial</div>
          <div style={{ fontWeight: 700, fontSize: 20, color: 'var(--ink)', marginBottom: 4 }}>Business Enquiry</div>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>Submit your details and our commercial team will be in touch.</div>
        </div>

        {submitted ? (
          <div style={{ textAlign: 'center', padding: '28px 0' }}>
            <div style={{ display: 'inline-flex', padding: 12, borderRadius: '50%', background: 'var(--success-light)', color: 'var(--success)', marginBottom: 12 }}>
              <CheckCircle2 size={32} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>Enquiry received</div>
            <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>We'll be in touch within 1 business day.</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
              <F label="Company Name *"><input style={inp} required value={form.company} onChange={e => set('company', e.target.value)} /></F>
              <F label="Website"><input style={inp} value={form.website} onChange={e => set('website', e.target.value)} placeholder="company.com" /></F>
              <F label="Industry"><input style={inp} value={form.industry} onChange={e => set('industry', e.target.value)} placeholder="Manufacturing, Logistics..." /></F>
              <F label="Energy Interest">
                <select style={inp} value={form.category} onChange={e => set('category', e.target.value)}>
                  {['ESS','Mobility','MHE','VPP'].map(c => <option key={c}>{c}</option>)}
                </select>
              </F>
              <F label="Contact Name *"><input style={inp} required value={form.contactName} onChange={e => set('contactName', e.target.value)} /></F>
              <F label="Your Title"><input style={inp} value={form.contactTitle} onChange={e => set('contactTitle', e.target.value)} /></F>
              <F label="Email *"><input type="email" style={inp} required value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} /></F>
              <F label="Phone / WhatsApp"><input style={inp} value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} /></F>
            </div>
            <F label="Product or requirement (optional)">
              <input style={inp} value={form.product} onChange={e => set('product', e.target.value)} placeholder="e.g. Grid storage, EV charging, Forklift batteries..." />
            </F>
            <F label="Anything else we should know?">
              <textarea style={{ ...inp, height: 72, resize: 'vertical' }} value={form.notes} onChange={e => set('notes', e.target.value)} />
            </F>
            {error && (
              <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 6, background: 'var(--danger-light)', color: 'var(--danger)', fontSize: 12.5 }}>
                {error}
              </div>
            )}
            <button type="submit" disabled={saving} style={{ width: '100%', padding: '12px 0', background: '#0D9488', color: 'white', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer', marginTop: 8 }}>
              {saving ? 'Submitting...' : 'Submit Enquiry'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

function F({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 5 }}>{label}</label>
      {children}
    </div>
  )
}

const inp = { width: '100%', padding: '8px 10px', borderRadius: 7, border: '1px solid #E2E8F0', fontSize: 13, color: '#0F172A' }
