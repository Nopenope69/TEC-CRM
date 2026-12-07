import { useState } from 'react'
import { X } from 'lucide-react'

function fmtINR(n) {
  if (!n || isNaN(n) || n <= 0) return '—'
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(2)} L`
  return `₹${Number(n).toLocaleString('en-IN')}`
}

export default function ProposalPromptModal({ lead, targetStage, onConfirm, onSkip, onCancel }) {
  const [expectedVolume, setExpectedVolume] = useState(lead.expectedVolume || '')
  const [unitPrice, setUnitPrice] = useState(lead.unitPrice || '')
  const [expectedCloseDate, setExpectedCloseDate] = useState(lead.expectedCloseDate ? lead.expectedCloseDate.slice(0, 10) : '')
  const [saving, setSaving] = useState(false)

  const calc = Number(expectedVolume) > 0 && Number(unitPrice) > 0
    ? Number(expectedVolume) * Number(unitPrice)
    : Number(lead.dealValue || 0)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    const patch = {}
    if (expectedVolume !== '') patch.expectedVolume = expectedVolume
    if (unitPrice !== '') patch.unitPrice = unitPrice
    if (expectedCloseDate) patch.expectedCloseDate = expectedCloseDate
    await onConfirm(patch)
    setSaving(false)
  }

  return (
    <div
      onClick={onCancel}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(16,44,48,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 16
      }}
    >
      <form
        onSubmit={submit}
        onClick={e => e.stopPropagation()}
        className="tec-card"
        style={{ width: '100%', maxWidth: 420, overflow: 'hidden', boxShadow: '0 20px 50px rgba(16,44,48,0.22)' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>Add Commercials for {targetStage}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{lead.company}</div>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--muted)', display: 'flex', padding: 4 }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 12.5, color: 'var(--mid)' }}>
            Keep your pipeline forecast accurate by filling in deal size and expected close date.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={lbl}>Expected Volume</label>
              <input
                type="number"
                min="0"
                value={expectedVolume}
                onChange={e => setExpectedVolume(e.target.value)}
                placeholder="e.g. 500"
                className="tec-input"
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label style={lbl}>Unit Price (₹)</label>
              <input
                type="number"
                min="0"
                value={unitPrice}
                onChange={e => setUnitPrice(e.target.value)}
                placeholder="e.g. 12000"
                className="tec-input"
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ padding: '8px 10px', background: 'var(--canvas)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase' }}>Deal Value</span>
            <span className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>{fmtINR(calc)}</span>
          </div>

          <div>
            <label style={lbl}>Expected Close Date</label>
            <input
              type="date"
              value={expectedCloseDate}
              onChange={e => setExpectedCloseDate(e.target.value)}
              className="tec-input"
              style={{ width: '100%' }}
            />
          </div>
        </div>

        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--border)', background: 'var(--canvas)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={onSkip} disabled={saving} className="tec-btn-secondary" style={{ fontSize: 12.5 }}>
            Skip &amp; Move
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onCancel} className="tec-btn-secondary" style={{ fontSize: 12.5 }}>Cancel</button>
            <button type="submit" disabled={saving} className="tec-btn-primary" style={{ fontSize: 12.5 }}>
              {saving ? 'Saving...' : 'Save & Move'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

const lbl = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }
