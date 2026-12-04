import { useState } from 'react'

const DEFAULT_REASONS = [
  'Price / Budget',
  'Competitor',
  'Timing / Not Ready',
  'No Response',
  'Not a Fit',
  'Other'
]

export default function LossReasonModal({ lead, reasons = DEFAULT_REASONS, onConfirm, onCancel }) {
  const [reason, setReason] = useState(reasons[0] || 'Other')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    await onConfirm(reason, note.trim())
    setSaving(false)
  }

  return (
    <div
      onClick={onCancel}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: 16
      }}
    >
      <form
        onSubmit={submit}
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--white)', borderRadius: 12, width: '100%', maxWidth: 420,
          boxShadow: '0 20px 50px rgba(0,0,0,0.2)', overflow: 'hidden', border: '1px solid var(--border)'
        }}
      >
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--deep)' }}>Mark Deal as Closed Lost</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{lead.company}</div>
          </div>
          <button type="button" onClick={onCancel} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--muted)' }}>✕</button>
        </div>

        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
              Loss Reason
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {reasons.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  style={{
                    padding: '6px 11px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                    border: reason === r ? '1px solid var(--red)' : '1px solid var(--border)',
                    background: reason === r ? 'var(--red-light)' : 'var(--white)',
                    color: reason === r ? '#B91C1C' : 'var(--mid)'
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
              Context / Competitor / Notes (optional)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="e.g. Went with XYZ battery at 12% lower quote, revisit in Q3..."
              style={{
                width: '100%', padding: '8px 10px', borderRadius: 7, border: '1px solid var(--border)',
                fontSize: 13, resize: 'vertical', outline: 'none'
              }}
            />
          </div>
        </div>

        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{ padding: '7px 14px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--white)', color: 'var(--mid)', fontSize: 13, fontWeight: 600 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{ padding: '7px 16px', borderRadius: 7, border: 'none', background: 'var(--red)', color: 'var(--white)', fontSize: 13, fontWeight: 600 }}
          >
            {saving ? 'Saving...' : 'Mark Closed Lost'}
          </button>
        </div>
      </form>
    </div>
  )
}
