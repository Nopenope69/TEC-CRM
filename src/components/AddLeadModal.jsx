import { useContext, useState, useMemo, useRef } from 'react'
import { X, AlertTriangle } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import SubSegmentSelect from './SubSegmentSelect.jsx'
import CreatableCatalogSelect from './CreatableCatalogSelect.jsx'

export default function AddLeadModal({ onClose }) {
  const { settings, owner, leads, upsertLead, openLead, showToast } = useContext(AppContext)
  const [form, setForm] = useState({
    company: '', website: '', industry: '', size: '',
    category: settings?.categories[0] || '',
    product: '',
    tecProduct: '',
    stage: settings?.stages[0] || 'Prospected',
    owner: owner,
    priority: 'medium',
    expectedVolume: '',
    unitPrice: '',
    notes: '',
    nextAction: '',
    nextActionDue: '',
    expectedCloseDate: '',
    contactName: '', contactTitle: '', contactEmail: '', contactPhone: ''
  })
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const duplicates = useMemo(() => {
    if (!form.company.trim() || form.company.trim().length < 3) return []
    const q = form.company.trim().toLowerCase()
    return (leads || []).filter(l => l.company?.toLowerCase().includes(q) || q.includes(l.company?.toLowerCase()))
  }, [form.company, leads])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const computedValue = (Number(form.expectedVolume) > 0 && Number(form.unitPrice) > 0)
    ? Number(form.expectedVolume) * Number(form.unitPrice)
    : 0
  const fmtINR = n => n >= 10000000 ? `₹${(n/10000000).toFixed(2)} Cr` : n >= 100000 ? `₹${(n/100000).toFixed(2)} L` : `₹${n.toLocaleString('en-IN')}`

  async function submit(e) {
    e.preventDefault()
    if (!form.company.trim()) return alert('Company name required')
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    const contacts = form.contactName ? [{
      name: form.contactName, title: form.contactTitle,
      email: form.contactEmail, phone: form.contactPhone,
      whatsapp: form.contactPhone, linkedin: '', isPrimary: true
    }] : []
    try {
      const lead = await apiFetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          contacts,
          nextActionDue: form.nextActionDue ? new Date(form.nextActionDue).toISOString() : null
        })
      })
      upsertLead(lead)
      savingRef.current = false
      setSaving(false)
      onClose()
      openLead(lead.id)
    } catch (err) {
      savingRef.current = false
      setSaving(false)
      if (showToast) showToast(err.message)
      else alert(err.message)
    }
  }

  return (
    <div style={overlay}>
      <div style={modal}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--ink)' }}>New lead</h3>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--muted)', display: 'flex', padding: 4 }}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={submit}>
          <div style={grid2}>
            <Field label="Company *">
              <input style={inp} value={form.company} onChange={e => set('company', e.target.value)} placeholder="Company name" required />
              {duplicates.length > 0 && (
                <div style={{ marginTop: 6, background: 'var(--warning-light)', border: '1px solid #E5C79C', borderRadius: 6, padding: '7px 10px' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--warning)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <AlertTriangle size={13} /> Possible duplicate{duplicates.length > 1 ? 's' : ''} found
                  </div>
                  {duplicates.slice(0, 3).map(d => (
                    <div key={d.id} style={{ fontSize: 11, color: '#78350F', display: 'flex', gap: 6 }}>
                      <span style={{ fontWeight: 600 }}>{d.company}</span>
                      <span style={{ color: '#A16207' }}>· {d.stage} · {d.owner}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 10, color: '#A16207', marginTop: 4 }}>You can still add this lead if it's a different entity.</div>
                </div>
              )}
            </Field>
            <Field label="Website">
              <input style={inp} value={form.website} onChange={e => set('website', e.target.value)} placeholder="company.com" />
            </Field>
            <Field label="Industry">
              <input style={inp} value={form.industry} onChange={e => set('industry', e.target.value)} placeholder="Automotive, Logistics..." />
            </Field>
            <Field label="Company Size">
              <select style={inp} value={form.size} onChange={e => set('size', e.target.value)}>
                <option value="">Select</option>
                {['1-50','50-200','200-500','500-1000','1000-5000','5000-10000','10000+'].map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Business Line">
              <select style={inp} value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value, product: '', tecProduct: '' }))}>
                {settings?.categories.map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Sub-Segment">
              <SubSegmentSelect category={form.category} value={form.product} onChange={v => set('product', v)} style={inp} />
            </Field>
            <Field label="Product / Model">
              <CreatableCatalogSelect
                catalog="productsByCategory"
                category={form.category}
                value={form.tecProduct}
                onChange={v => set('tecProduct', v)}
                placeholder="Select product / model..."
                addPlaceholder="Enter custom product..."
                style={inp}
              />
            </Field>
            <Field label="Stage">
              <select style={inp} value={form.stage} onChange={e => set('stage', e.target.value)}>
                {settings?.stages.map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Owner">
              <select style={inp} value={form.owner} onChange={e => set('owner', e.target.value)}>
                {settings?.owners.map(o => <option key={o}>{o}</option>)}
              </select>
            </Field>
            <Field label="Expected Volume">
              <input style={inp} type="number" min="0" value={form.expectedVolume} onChange={e => set('expectedVolume', e.target.value)} placeholder="e.g. 500 units / kWh" />
            </Field>
            <Field label="Unit Price (₹)">
              <input style={inp} type="number" min="0" value={form.unitPrice} onChange={e => set('unitPrice', e.target.value)} placeholder="e.g. 5000" />
            </Field>
          </div>

          <div style={{ marginBottom: 16, padding: '10px 12px', background: 'var(--canvas)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Deal Value (Volume × Unit Price)</span>
            <span className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{computedValue > 0 ? fmtINR(computedValue) : '—'}</span>
          </div>

          <div style={{ marginBottom: 16 }}>
            <Field label="Priority">
              <div style={{ display: 'flex', gap: 8 }}>
                {['low','medium','high'].map(p => (
                  <button type="button" key={p} onClick={() => set('priority', p)} style={{
                    padding: '5px 14px', borderRadius: 6, border: '1px solid var(--border)',
                    fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    background: form.priority === p ? (p === 'high' ? 'var(--amber)' : p === 'medium' ? 'var(--teal)' : 'var(--mid)') : 'var(--white)',
                    color: form.priority === p ? 'var(--white)' : 'var(--muted)'
                  }}>{p.charAt(0).toUpperCase() + p.slice(1)}</button>
                ))}
              </div>
            </Field>
          </div>

          <div style={{ ...grid2, marginBottom: 0 }}>
            <Field label="Next Action">
              <input style={inp} value={form.nextAction} onChange={e => set('nextAction', e.target.value)} placeholder="What needs to happen next?" />
            </Field>
            <Field label="Due Date">
              <input type="date" style={inp} value={form.nextActionDue} onChange={e => set('nextActionDue', e.target.value)} />
            </Field>
            <Field label="Expected Close Date">
              <input type="date" style={inp} value={form.expectedCloseDate} onChange={e => set('expectedCloseDate', e.target.value)} />
            </Field>
          </div>

          <hr style={{ margin: '16px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>Primary Contact (optional)</div>

          <div style={grid2}>
            <Field label="Name">
              <input style={inp} value={form.contactName} onChange={e => set('contactName', e.target.value)} placeholder="Full name" />
            </Field>
            <Field label="Title">
              <input style={inp} value={form.contactTitle} onChange={e => set('contactTitle', e.target.value)} placeholder="VP Operations" />
            </Field>
            <Field label="Email">
              <input type="email" style={inp} value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} placeholder="email@company.com" />
            </Field>
            <Field label="Phone / WhatsApp">
              <input style={inp} value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} placeholder="+91 98..." />
            </Field>
          </div>

          <Field label="Notes">
            <textarea style={{ ...inp, height: 64, resize: 'vertical' }} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Any context about this lead..." />
          </Field>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
            <button type="button" onClick={onClose} style={btnSec}>Cancel</button>
            <button type="submit" disabled={saving} style={btnPrimary}>{saving ? 'Saving...' : 'Add Lead'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--mid)', marginBottom: 5 }}>{label}</label>
      {children}
    </div>
  )
}

const overlay = { position: 'fixed', inset: 0, background: 'rgba(16,44,48,0.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 100, padding: 20, overflowY: 'auto' }
const modal = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 24, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto', margin: 'auto', boxShadow: '0 20px 60px rgba(16,44,48,0.22)' }
const grid2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 16px' }
const inp = { width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--ink)', background: 'var(--surface)' }
const btnPrimary = { padding: '8px 18px', background: 'var(--tec-teal)', color: '#fff', border: 'none', borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const btnSec = { padding: '8px 14px', background: 'var(--surface)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 13, fontWeight: 500, cursor: 'pointer' }
