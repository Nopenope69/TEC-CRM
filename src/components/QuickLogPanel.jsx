import { useState, useEffect, useRef } from 'react'
import { X, Mail, MessageCircle, Check } from 'lucide-react'
import { apiFetch } from '../lib/api.js'
import { waLink } from '../lib/format.js'

const EMAIL_TYPES = ['Email', 'Cold Email', 'Follow-up Email']
const WA_TYPES = ['WhatsApp', 'Follow-up']

export default function QuickLogPanel({ lead, settings, currentOwner, initialType = 'Email', onClose, onLogged }) {
  const [form, setForm] = useState({
    type: initialType || 'Email',
    subject: '',
    note: '',
    contactId: '',
    date: new Date().toISOString().slice(0, 16)
  })
  const [nextAction, setNextAction] = useState(lead?.nextAction || '')
  const [nextActionDue, setNextActionDue] = useState(lead?.nextActionDue ? lead.nextActionDue.slice(0, 10) : '')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const primary = lead?.contacts?.find(c => c.isPrimary) || lead?.contacts?.[0]
    setForm(f => ({ ...f, type: initialType || 'Email', contactId: primary?.id || '' }))
    setNextAction(lead?.nextAction || '')
    setNextActionDue(lead?.nextActionDue ? lead.nextActionDue.slice(0, 10) : '')
  }, [lead, initialType])

  function addDaysStr(days) {
    const d = new Date(Date.now() + days * 86400000)
    return d.toISOString().slice(0, 10)
  }

  function applyTemplate(t) {
    const contact = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    const vars = {
      '{{contact_name}}': contact?.name || 'there',
      '{{company}}': lead.company || '',
      '{{owner}}': currentOwner || ''
    }
    const fill = str => (str || '').replace(/\{\{[^}]+\}\}/g, m => vars[m] || m)
    setForm(f => ({ ...f, note: fill(t.body), subject: fill(t.subject || '') }))
  }

  function buildEmailLink() {
    const c = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    if (!c?.email) return null
    return `mailto:${c.email}?subject=${encodeURIComponent(form.subject)}&body=${encodeURIComponent(form.note)}`
  }

  function buildWALink() {
    const c = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    return waLink(c?.whatsapp || c?.phone, form.note)
  }

  async function log() {
    if (!form.note.trim() || savingRef.current) return
    savingRef.current = true
    setError('')
    setSaving(true)
    try {
      const createdAct = await apiFetch(`/api/leads/${lead.id}/activities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, owner: currentOwner, date: new Date(form.date).toISOString() })
      })
      const origDue = lead?.nextActionDue ? lead.nextActionDue.slice(0, 10) : ''
      let updatedLead = {
        ...lead,
        activities: [...(lead.activities || []), createdAct],
        updatedAt: new Date().toISOString(),
        version: (lead.version || 1) + 1,
      }
      if (nextAction.trim() !== (lead?.nextAction || '') || nextActionDue !== origDue) {
        const putRes = await apiFetch(`/api/leads/${lead.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nextAction: nextAction.trim(),
            nextActionDue: nextActionDue ? new Date(nextActionDue).toISOString() : null
          })
        })
        updatedLead = putRes
      }
      setSaving(false)
      setDone(true)
      onLogged(updatedLead)
      setTimeout(() => { savingRef.current = false; setDone(false); onClose() }, 250)
    } catch (err) {
      savingRef.current = false
      setSaving(false)
      setError(err.message)
    }
  }

  const isEmail = EMAIL_TYPES.includes(form.type)
  const isWA = WA_TYPES.includes(form.type)
  const relevantTemplates = (settings?.templates || []).filter(t =>
    (isEmail && t.type === 'Email') || (isWA && t.type === 'WhatsApp')
  )

  const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]

  return (
    <>
      {/* Backdrop */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.2)', zIndex: 150 }} />

      {/* Panel */}
      <div style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, width: 380,
        background: 'var(--white)', boxShadow: '-4px 0 24px rgba(0,0,0,0.12)',
        zIndex: 151, display: 'flex', flexDirection: 'column',
        animation: 'slideIn 0.2s ease'
      }}>
        <style>{`@keyframes slideIn { from { transform: translateX(100%) } to { transform: translateX(0) } }`}</style>

        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', background: 'var(--deep-teal)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>{lead.company}</div>
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                {lead.stage} · {lead.category}
                {primary ? ` · ${primary.name}` : ''}
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.65)', display: 'flex', padding: 2 }}><X size={18} /></button>
          </div>
          <div style={{ fontSize: 12, color: '#8ED0D6', fontWeight: 600, marginTop: 6 }}>Log Activity</div>
        </div>

        {/* Form */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>

          {/* Type */}
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Activity Type</label>
            <select style={inp} value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value, note: '', subject: '' }))}>
              {(settings?.activityTypes || []).map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          {/* Contact */}
          {lead.contacts?.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>Contact</label>
              <select style={inp} value={form.contactId} onChange={e => setForm(f => ({ ...f, contactId: e.target.value }))}>
                <option value="">None</option>
                {lead.contacts.map(c => <option key={c.id} value={c.id}>{c.name}{c.isPrimary ? ' (primary)' : ''}</option>)}
              </select>
            </div>
          )}

          {/* Template picker */}
          {relevantTemplates.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>Use Template</label>
              <select style={inp} defaultValue="" onChange={e => {
                const t = relevantTemplates.find(t => t.id === e.target.value)
                if (t) applyTemplate(t)
                e.target.value = ''
              }}>
                <option value="" disabled>Pick a template...</option>
                {relevantTemplates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}

          {/* Subject — email only */}
          {isEmail && (
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>Subject</label>
              <input style={inp} value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="Email subject..." />
            </div>
          )}

          {/* Body */}
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Notes / Message</label>
            <textarea style={{ ...inp, height: 140, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
              value={form.note}
              onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
              placeholder="What happened? Or paste your outreach message..."
              autoFocus
            />
          </div>

          {/* Date */}
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Date & Time</label>
            <input type="datetime-local" style={inp} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
          </div>

          {/* Next Step & Due Date coupling */}
          <div style={{ marginBottom: 14, padding: 12, background: 'var(--canvas)', borderRadius: 6, border: '1px solid var(--border)' }}>
            <label style={{ ...lbl, marginBottom: 6 }}>Next Step (updates lead)</label>
            <input
              style={{ ...inp, marginBottom: 8 }}
              value={nextAction}
              onChange={e => setNextAction(e.target.value)}
              placeholder="e.g. Send revised proposal..."
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="date"
                style={{ ...inp, flex: 1, minWidth: 130 }}
                value={nextActionDue}
                onChange={e => setNextActionDue(e.target.value)}
              />
              {[
                { label: '+2d', days: 2 },
                { label: '+3d', days: 3 },
                { label: '+1w', days: 7 },
              ].map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setNextActionDue(addDaysStr(p.days))}
                  className="tec-btn-secondary"
                  style={{ padding: '5px 8px', fontSize: 11.5 }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Open in email / WA */}
          {isEmail && buildEmailLink() && (
            <a href={buildEmailLink()} target="_blank" rel="noreferrer" style={{ ...actionBtn, color: 'var(--blue)', borderColor: '#C5D8E2', background: 'var(--blue-light)', marginBottom: 8 }}>
              <Mail size={14} /> Open in Email App
            </a>
          )}
          {isWA && buildWALink() && (
            <a href={buildWALink()} target="_blank" rel="noreferrer" style={{ ...actionBtn, color: 'var(--success)', borderColor: '#C2DBCE', background: 'var(--success-light)', marginBottom: 8 }}>
              <MessageCircle size={14} /> Open WhatsApp
            </a>
          )}
        </div>

        {/* Footer */}
        {error && (
          <div style={{ margin: '0 20px 8px', padding: '7px 10px', borderRadius: 6, background: 'var(--danger-light)', color: 'var(--danger)', fontSize: 12 }}>
            {error}
          </div>
        )}
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8 }}>
          <button type="button" onClick={onClose} style={btnSec}>Cancel</button>
          <button type="button" onClick={log} disabled={saving || !form.note.trim()} style={{
            ...btnPrimary, flex: 1,
            opacity: !form.note.trim() ? 0.5 : 1,
            background: done ? 'var(--success)' : 'var(--tec-teal)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6
          }}>
            {done ? <><Check size={14} /> Logged</> : saving ? 'Saving...' : 'Log Activity'}
          </button>
        </div>
      </div>
    </>
  )
}

const inp = { width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--ink)', background: 'var(--surface)', boxSizing: 'border-box' }
const lbl = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 5 }
const btnPrimary = { padding: '8px 16px', background: 'var(--tec-teal)', color: '#fff', border: 'none', borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'background 0.2s' }
const btnSec = { padding: '8px 14px', background: 'var(--surface)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 13, fontWeight: 500, cursor: 'pointer' }
const actionBtn = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', padding: '8px 14px', borderRadius: 6, border: '1px solid', fontSize: 13, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', boxSizing: 'border-box' }
