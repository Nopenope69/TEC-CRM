import { useContext, useState, useEffect } from 'react'
import { AppContext } from '../App.jsx'

const STAGE_COLORS = {
  'Prospected':    ['#6B7280', '#F3F4F6'],
  'Outreached':    ['#2563EB', '#DBEAFE'],
  'Connected':     ['#7C3AED', '#EDE9FE'],
  'Meeting Done':  ['#0D9488', '#CCFBF1'],
  'Site Audit':    ['#D97706', '#FEF3C7'],
  'Proposal Sent': ['#EA580C', '#FFEDD5'],
  'Negotiation':   ['#DC2626', '#FEE2E2'],
  'Pilot':         ['#15803D', '#DCFCE7'],
  'Customer':      ['#166534', '#BBF7D0'],
}

const ACT_ICONS = {
  'Email': '📧', 'WhatsApp': '💬', 'Call': '📞', 'LinkedIn': '💼',
  'Meeting': '🤝', 'Site Audit': '🔍', 'Proposal': '📄', 'Follow-up': '🔁', 'Internal Note': '📝'
}

const STAGE_PROB = {
  'Prospected': 5, 'Outreached': 10, 'Connected': 20, 'Meeting Done': 30,
  'Site Audit': 40, 'Proposal Sent': 50, 'Negotiation': 70, 'Pilot': 85, 'Customer': 100
}

// wa.me needs a full international number. Indian numbers are usually typed as 10
// digits (or with a leading 0), so those default to +91.
function waLink(raw, text = '') {
  let d = String(raw || '').replace(/\D/g, '')
  if (!d) return null
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 10) d = '91' + d
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

function fmtValue(v) {
  if (!v || isNaN(v)) return '—'
  const n = Number(v)
  if (n >= 10000000) return `₹${(n/10000000).toFixed(1)}Cr`
  if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

function fmtDate(d) {
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
function fmtDateTime(d) {
  return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
function timeAgo(d) {
  if (!d) return ''
  const s = Math.floor((Date.now() - new Date(d)) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const days = Math.floor(h / 24); if (days < 7) return `${days}d ago`
  const w = Math.floor(days / 7); if (w < 5) return `${w}w ago`
  const mo = Math.floor(days / 30); if (mo < 12) return `${mo}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

export default function LeadDetail({ leadId, onBack }) {
  const { settings, owner: currentOwner, refresh } = useContext(AppContext)
  const [lead, setLead] = useState(null)
  const [tab, setTab] = useState('activity')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [actForm, setActForm] = useState({ type: 'Email', note: '', subject: '', contactId: '', date: new Date().toISOString().slice(0,16) })
  const [showActForm, setShowActForm] = useState(false)
  const [showAddContact, setShowAddContact] = useState(false)
  const [editingContactId, setEditingContactId] = useState(null) // null = adding a new contact
  const [contactForm, setContactForm] = useState({ name:'', title:'', email:'', phone:'', whatsapp:'', linkedin:'', isPrimary: false })
  const [stageNote, setStageNote] = useState('')
  const [changingStage, setChangingStage] = useState(false)
  const [showEnrichModal, setShowEnrichModal] = useState(false)
  const [enrichDomain, setEnrichDomain] = useState('')
  const [enriching, setEnriching] = useState(false)
  const [showHandoff, setShowHandoff] = useState(false)
  const [handoffOwner, setHandoffOwner] = useState('')
  const [handoffNote, setHandoffNote] = useState('')

  async function togglePin() {
    if (!lead) return
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: !lead.pinned })
    })
    await load()
    refresh()
  }

  async function load() {
    if (!leadId) return
    const res = await fetch(`/api/leads/${leadId}`)
    const data = await res.json()
    setLead(data)
    setForm({
      company: data.company, website: data.website, industry: data.industry,
      size: data.size, category: data.category, product: data.product,
      owner: data.owner, priority: data.priority, notes: data.notes,
      expectedVolume: data.expectedVolume || '', unitPrice: data.unitPrice || '',
      dealValue: data.dealValue || '',
      nextAction: data.nextAction, nextActionDue: data.nextActionDue ? data.nextActionDue.slice(0,10) : '',
      expectedCloseDate: data.expectedCloseDate ? data.expectedCloseDate.slice(0,10) : ''
    })
  }

  useEffect(() => { load() }, [leadId])

  if (!lead) return <div style={{ padding: 40, color: 'var(--muted)' }}>Loading...</div>

  const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
  const [stageColor, stageBg] = STAGE_COLORS[lead.stage] || ['#6B7280', '#F3F4F6']

  async function saveField() {
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, nextActionDue: form.nextActionDue ? new Date(form.nextActionDue).toISOString() : null })
    })
    setEditing(false)
    load()
    refresh()
  }

  async function moveStage(newStage) {
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: newStage, movedBy: currentOwner, stageNote })
    })
    setChangingStage(false)
    setStageNote('')
    load()
    refresh()
  }

  function applyTemplate(t) {
    if (!t) return
    const contact = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    const vars = {
      '{{contact_name}}': contact?.name || 'there',
      '{{company}}': lead.company || '',
      '{{owner}}': currentOwner || 'Vishvender'
    }
    const filled = (str) => str.replace(/\{\{[^}]+\}\}/g, m => vars[m] || m)
    setActForm(f => ({ ...f, note: filled(t.body), subject: filled(t.subject || '') }))
  }

  function buildEmailLink() {
    const contact = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    if (!contact?.email) return null
    const subject = encodeURIComponent(actForm.subject || '')
    const body = encodeURIComponent(actForm.note || '')
    return `mailto:${contact.email}?subject=${subject}&body=${body}`
  }

  function buildWhatsAppLink() {
    const contact = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
    if (!contact?.whatsapp && !contact?.phone) return null
    return waLink(contact.whatsapp || contact.phone, actForm.note || '')
  }

  async function logActivity() {
    if (!actForm.note.trim()) return
    await fetch(`/api/leads/${lead.id}/activities`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...actForm, owner: currentOwner, date: new Date(actForm.date).toISOString() })
    })
    setActForm({ type: 'Email', note: '', subject: '', contactId: '', date: new Date().toISOString().slice(0,16) })
    setShowActForm(false)
    load()
  }

  async function requestEnrichment() {
    setEnriching(true)
    await fetch(`/api/leads/${lead.id}/enrich-request`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: enrichDomain })
    })
    setEnriching(false)
    setShowEnrichModal(false)
    load()
  }

  async function handoffLead() {
    if (!handoffOwner) return
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: handoffOwner })
    })
    await fetch(`/api/leads/${lead.id}/activities`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'Internal Note', owner: currentOwner,
        date: new Date().toISOString(),
        note: `🔄 Lead handed off from ${lead.owner} to ${handoffOwner}.${handoffNote ? ' Note: ' + handoffNote : ''}`
      })
    })
    setShowHandoff(false)
    setHandoffOwner('')
    setHandoffNote('')
    load()
    refresh()
  }

  function renderNoteWithMentions(text) {
    if (!text) return null
    const parts = text.split(/(@\w+)/g)
    return parts.map((p, i) =>
      p.startsWith('@')
        ? <mark key={i} style={{ background: '#FEF3C7', color: '#92400E', borderRadius: 3, padding: '0 2px', fontWeight: 600 }}>{p}</mark>
        : p
    )
  }

  async function deleteActivity(actId) {
    await fetch(`/api/leads/${lead.id}/activities/${actId}`, { method: 'DELETE' })
    load()
  }

  const BLANK_CONTACT = { name:'', title:'', email:'', phone:'', whatsapp:'', linkedin:'', isPrimary: false }

  function startAddContact() {
    if (showAddContact && !editingContactId) { setShowAddContact(false); return }
    setEditingContactId(null)
    setContactForm(BLANK_CONTACT)
    setShowAddContact(true)
  }

  function startEditContact(c) {
    setEditingContactId(c.id)
    setContactForm({ ...BLANK_CONTACT, ...c })
    setShowAddContact(true)
  }

  function cancelContactForm() {
    setShowAddContact(false)
    setEditingContactId(null)
    setContactForm(BLANK_CONTACT)
  }

  // Add a new contact, or save edits to an existing one (PUT merges onto the contact)
  async function saveContact() {
    if (!contactForm.name.trim()) return
    const url = editingContactId ? `/api/leads/${lead.id}/contacts/${editingContactId}` : `/api/leads/${lead.id}/contacts`
    await fetch(url, {
      method: editingContactId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(contactForm)
    })
    cancelContactForm()
    load()
  }

  async function deleteContact(cId) {
    if (!window.confirm('Remove this contact?')) return
    await fetch(`/api/leads/${lead.id}/contacts/${cId}`, { method: 'DELETE' })
    load()
  }

  async function setPrimary(cId) {
    await fetch(`/api/leads/${lead.id}/contacts/${cId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPrimary: true })
    })
    load()
  }

  const sortedActivities = [...(lead.activities || [])].sort((a,b) => new Date(b.date) - new Date(a.date))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', background: 'var(--white)', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', color: 'var(--teal)', cursor: 'pointer', fontSize: 13, fontWeight: 600, padding: '4px 0' }}>← Back</button>
        <button onClick={togglePin} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 22, lineHeight: 1, color: lead.pinned ? '#F59E0B' : '#D1D5DB', padding: 0 }} title={lead.pinned ? 'Unpin from priority' : 'Mark as priority'}>{lead.pinned ? '★' : '☆'}</button>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--deep)' }}>{lead.company}</h2>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 20, background: stageBg, color: stageColor }}>{lead.stage}</span>
            {lead.source === 'inbound' && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', background: 'var(--purple-light)', padding: '2px 8px', borderRadius: 20 }}>INBOUND</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
            {lead.category} · {lead.product} · Owner: {lead.owner}
            {primary && ` · ${primary.name}, ${primary.title}`}
          </div>
        </div>
        {!editing
          ? <button onClick={() => setEditing(true)} style={btnSec}>Edit</button>
          : <><button onClick={saveField} style={btnPrimary}>Save</button><button onClick={() => setEditing(false)} style={btnSec}>Cancel</button></>
        }
        <button onClick={() => { setEnrichDomain(lead.website || ''); setShowEnrichModal(true) }} style={{
          ...btnSec,
          color: lead.enrichmentStatus === 'enriched' ? '#15803D' : lead.enrichmentStatus === 'pending' ? '#D97706' : 'var(--teal-dark)',
          border: `1px solid ${lead.enrichmentStatus === 'enriched' ? '#86EFAC' : lead.enrichmentStatus === 'pending' ? '#FDE68A' : 'var(--teal)'}`,
        }}>
          {lead.enrichmentStatus === 'enriched' ? '✓ Enriched' : lead.enrichmentStatus === 'pending' ? '⏳ Pending' : '✦ Enrich with Clay'}
        </button>
        <button onClick={() => { setHandoffOwner(''); setShowHandoff(true) }} style={{ ...btnSec, fontSize: 12 }}>🔄 Hand Off</button>
        <button onClick={() => setChangingStage(true)} style={{ ...btnPrimary, background: stageColor }}>Move Stage →</button>
      </div>

      {/* Stage mover */}
      {changingStage && (
        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--teal-dark)' }}>Move to:</span>
          {settings?.stages.filter(s => s !== lead.stage).map(s => (
            <button key={s} onClick={() => moveStage(s)} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--teal)', background: 'var(--white)', color: 'var(--teal-dark)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{s}</button>
          ))}
          <input placeholder="Note (optional)..." value={stageNote} onChange={e => setStageNote(e.target.value)}
            style={{ flex: 1, minWidth: 160, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }} />
          <button onClick={() => setChangingStage(false)} style={{ ...btnSec, padding: '5px 10px' }}>Cancel</button>
        </div>
      )}

      <div style={{ flex: 1, overflow: 'auto', display: 'flex' }} className="tec-detail-body">
        {/* Left: editable fields */}
        <div style={{ width: 300, borderRight: '1px solid var(--border)', padding: '20px 20px', flexShrink: 0, overflowY: 'auto' }} className="tec-detail-left">
          {editing ? (
            <>
              <EditField label="Company" value={form.company} onChange={v => setForm(f=>({...f, company:v}))} />
              <EditField label="Website" value={form.website} onChange={v => setForm(f=>({...f, website:v}))} />
              <EditField label="Industry" value={form.industry} onChange={v => setForm(f=>({...f, industry:v}))} />
              <EditField label="Size" type="select" value={form.size} onChange={v => setForm(f=>({...f, size:v}))} options={['','1-50','50-200','200-500','500-1000','1000-5000','5000-10000','10000+']} />
              <EditField label="Category" type="select" value={form.category} onChange={v => setForm(f=>({...f, category:v}))} options={settings?.categories} />
              <EditField label="Product" value={form.product} onChange={v => setForm(f=>({...f, product:v}))} />
              <EditField label="Owner" type="select" value={form.owner} onChange={v => setForm(f=>({...f, owner:v}))} options={settings?.owners} />
              <EditField label="Priority" type="select" value={form.priority} onChange={v => setForm(f=>({...f, priority:v}))} options={['low','medium','high']} />
              <EditField label="Expected Volume" type="number" value={form.expectedVolume} onChange={v => setForm(f=>({...f, expectedVolume:v}))} />
              <EditField label="Unit Price (₹)" type="number" value={form.unitPrice} onChange={v => setForm(f=>({...f, unitPrice:v}))} />
              <div style={{ marginBottom: 12, padding: '8px 10px', background: '#F6F8F8', borderRadius: 6, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>Deal Value (Volume × Price)</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--deep)' }}>{(Number(form.expectedVolume) > 0 && Number(form.unitPrice) > 0) ? fmtValue(Number(form.expectedVolume) * Number(form.unitPrice)) : (form.dealValue ? fmtValue(form.dealValue) : '—')}</div>
              </div>
              <EditField label="Next Action" value={form.nextAction} onChange={v => setForm(f=>({...f, nextAction:v}))} />
              <EditField label="Due Date" type="date" value={form.nextActionDue} onChange={v => setForm(f=>({...f, nextActionDue:v}))} />
              <EditField label="Expected Close Date" type="date" value={form.expectedCloseDate} onChange={v => setForm(f=>({...f, expectedCloseDate:v}))} />
              <EditField label="Notes" type="textarea" value={form.notes} onChange={v => setForm(f=>({...f, notes:v}))} />
            </>
          ) : (
            <>
              <InfoRow label="Category" value={lead.category} />
              <InfoRow label="Product" value={lead.product} />
              <InfoRow label="Industry" value={lead.industry} />
              <InfoRow label="Size" value={lead.size} />
              <InfoRow label="Owner" value={lead.owner} />
              <InfoRow label="Priority" value={lead.priority?.toUpperCase()} />
              <InfoRow label="Source" value={lead.source} />
              {lead.dealValue ? (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>Deal Value</div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--deep)' }}>{fmtValue(lead.dealValue)}</div>
                  {(lead.expectedVolume && lead.unitPrice) ? (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{Number(lead.expectedVolume).toLocaleString('en-IN')} × ₹{Number(lead.unitPrice).toLocaleString('en-IN')}</div>
                  ) : null}
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {STAGE_PROB[lead.stage] || 0}% probability → weighted {fmtValue(lead.dealValue * (STAGE_PROB[lead.stage] || 0) / 100)}
                  </div>
                </div>
              ) : <InfoRow label="Deal Value" value="—" />}
              {lead.expectedCloseDate ? (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>Expected Close</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)' }}>{fmtDate(lead.expectedCloseDate)}</div>
                  {lead.slippageCount > 0 && (
                    <div style={{ fontSize: 11, fontWeight: 600, color: '#DC2626', marginTop: 2 }}>
                      ⚠ Slipped {lead.slippageCount}× · +{lead.slippageDays} days total
                    </div>
                  )}
                </div>
              ) : null}
              {lead.website && <InfoRow label="Website" value={<a href={`https://${lead.website}`} target="_blank" style={{ color: 'var(--teal)' }}>{lead.website}</a>} />}
              <InfoRow label="Added" value={fmtDate(lead.createdAt)} />
              <InfoRow label="Updated" value={fmtDate(lead.updatedAt)} />
              <hr style={{ margin: '14px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>Next Action</div>
              {lead.nextAction
                ? <>
                    <div style={{ fontSize: 13, color: 'var(--deep)', marginBottom: 4 }}>{lead.nextAction}</div>
                    {lead.nextActionDue && <div style={{ fontSize: 12, color: new Date(lead.nextActionDue) < new Date() ? 'var(--red)' : 'var(--muted)' }}>Due: {fmtDate(lead.nextActionDue)}</div>}
                  </>
                : <div style={{ fontSize: 12, color: 'var(--muted)' }}>—</div>
              }
              {lead.notes && (
                <>
                  <hr style={{ margin: '14px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Notes</span>
                    {lead.notesUpdatedAt && (
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                        updated {timeAgo(lead.notesUpdatedAt)}{lead.notesUpdatedBy ? ` · ${lead.notesUpdatedBy}` : ''}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--mid)', lineHeight: 1.6 }}>{lead.notes}</div>
                </>
              )}
            </>
          )}
        </div>

        {/* Right: tabs */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--white)', padding: '0 20px' }}>
            {[['activity','Activity Log'], ['contacts','Contacts'], ['history','Stage History']].map(([t, label]) => (
              <button key={t} onClick={() => setTab(t)} style={{
                padding: '12px 16px', border: 'none', background: 'none', cursor: 'pointer',
                fontSize: 13, fontWeight: tab === t ? 700 : 400,
                color: tab === t ? 'var(--teal)' : 'var(--muted)',
                borderBottom: tab === t ? '2px solid var(--teal)' : '2px solid transparent',
                marginBottom: -1
              }}>{label} {t === 'activity' ? `(${lead.activities?.length||0})` : t === 'contacts' ? `(${lead.contacts?.length||0})` : `(${lead.stageHistory?.length||0})`}</button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
            {/* ACTIVITY TAB */}
            {tab === 'activity' && (
              <>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => setShowActForm(v => !v)} style={btnPrimary}>+ Log Activity</button>
                </div>
                {showActForm && (
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <label style={labelStyle}>Type</label>
                        <select style={inp} value={actForm.type} onChange={e => setActForm(f=>({...f, type:e.target.value}))}>
                          {settings?.activityTypes.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Contact</label>
                        <select style={inp} value={actForm.contactId} onChange={e => setActForm(f=>({...f, contactId:e.target.value}))}>
                          <option value="">None</option>
                          {lead.contacts?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Date & Time</label>
                        <input type="datetime-local" style={inp} value={actForm.date} onChange={e => setActForm(f=>({...f, date:e.target.value}))} />
                      </div>
                    </div>

                    {/* Template picker — shows for Email and WhatsApp */}
                    {(() => {
                      const emailTypes = ['Email', 'Cold Email', 'Follow-up Email']
                      const waTypes = ['WhatsApp', 'Follow-up']
                      const isEmail = emailTypes.includes(actForm.type)
                      const isWA = waTypes.includes(actForm.type)
                      const relevantTemplates = (settings?.templates || []).filter(t =>
                        (isEmail && t.type === 'Email') || (isWA && t.type === 'WhatsApp')
                      )
                      if (!relevantTemplates.length) return null
                      return (
                        <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <label style={{ ...labelStyle, margin: 0, whiteSpace: 'nowrap' }}>Use Template</label>
                          <select style={{ ...inp, flex: 1 }} defaultValue="" onChange={e => {
                            const t = relevantTemplates.find(t => t.id === e.target.value)
                            if (t) applyTemplate(t)
                            e.target.value = ''
                          }}>
                            <option value="" disabled>Pick a template...</option>
                            {relevantTemplates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        </div>
                      )
                    })()}

                    {/* Subject line — email only */}
                    {['Email', 'Cold Email', 'Follow-up Email'].includes(actForm.type) && (
                      <div style={{ marginBottom: 10 }}>
                        <label style={labelStyle}>Subject</label>
                        <input style={inp} value={actForm.subject || ''} onChange={e => setActForm(f=>({...f, subject:e.target.value}))} placeholder="Email subject line..." />
                      </div>
                    )}

                    <div style={{ marginBottom: 10 }}>
                      <label style={labelStyle}>Body / Notes</label>
                      <textarea style={{ ...inp, height: 120, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }} value={actForm.note} onChange={e => setActForm(f=>({...f, note:e.target.value}))} placeholder="Write your message or paste notes from the call..." />
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {/* Action buttons */}
                      {['Email', 'Cold Email', 'Follow-up Email'].includes(actForm.type) && buildEmailLink() && (
                        <a href={buildEmailLink()} target="_blank" style={{ ...btnSec, textDecoration: 'none', fontSize: 12, padding: '6px 12px', color: '#1D4ED8', borderColor: '#BFDBFE', background: '#EFF6FF' }}>
                          📧 Open in Email
                        </a>
                      )}
                      {['WhatsApp', 'Follow-up'].includes(actForm.type) && buildWhatsAppLink() && (
                        <a href={buildWhatsAppLink()} target="_blank" style={{ ...btnSec, textDecoration: 'none', fontSize: 12, padding: '6px 12px', color: '#15803D', borderColor: '#BBF7D0', background: '#F0FDF4' }}>
                          💬 Open WhatsApp
                        </a>
                      )}
                      <div style={{ flex: 1 }} />
                      <button onClick={() => setShowActForm(false)} style={btnSec}>Cancel</button>
                      <button onClick={logActivity} style={btnPrimary}>Log Activity</button>
                    </div>
                  </div>
                )}
                {sortedActivities.length === 0
                  ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>No activities logged yet.</div>
                  : sortedActivities.map(act => {
                    const contact = lead.contacts?.find(c => c.id === act.contactId)
                    const isInternal = act.type === 'Internal Note'
                    return (
                      <div key={act.id} style={{
                        display: 'flex', gap: 12, marginBottom: 16, paddingBottom: 16,
                        borderBottom: '1px solid var(--border)',
                        background: isInternal ? '#FFFBEB' : 'transparent',
                        borderLeft: isInternal ? '3px solid #FDE68A' : 'none',
                        padding: isInternal ? '10px 12px' : '0 0 16px 0',
                        borderRadius: isInternal ? 6 : 0,
                        marginLeft: isInternal ? -4 : 0,
                        marginRight: isInternal ? -4 : 0
                      }}>
                        <div style={{ fontSize: 22, flexShrink: 0, marginTop: 2 }}>{ACT_ICONS[act.type] || '📝'}</div>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <span style={{ fontWeight: 700, fontSize: 13, color: isInternal ? '#92400E' : 'var(--deep)' }}>{act.type}</span>
                            {contact && <span style={{ fontSize: 11, color: 'var(--muted)' }}>with {contact.name}</span>}
                            <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 'auto' }}>{fmtDateTime(act.date)} · {timeAgo(act.date)} · {act.owner}</span>
                            <button onClick={() => deleteActivity(act.id)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }} title="Delete">×</button>
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--mid)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                            {renderNoteWithMentions(act.note)}
                          </div>
                        </div>
                      </div>
                    )
                  })
                }
              </>
            )}

            {/* CONTACTS TAB */}
            {tab === 'contacts' && (
              <>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={startAddContact} style={btnPrimary}>+ Add Contact</button>
                </div>
                {showAddContact && (
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      {[['name','Name *'],['title','Title'],['email','Email'],['phone','Phone'],['whatsapp','WhatsApp'],['linkedin','LinkedIn']].map(([k, lbl]) => (
                        <div key={k}>
                          <label style={labelStyle}>{lbl}</label>
                          <input style={inp} value={contactForm[k]} onChange={e => setContactForm(f=>({...f, [k]:e.target.value}))} />
                        </div>
                      ))}
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 12, cursor: 'pointer' }}>
                      <input type="checkbox" checked={contactForm.isPrimary} onChange={e => setContactForm(f=>({...f, isPrimary:e.target.checked}))} />
                      Set as primary contact
                    </label>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button onClick={cancelContactForm} style={btnSec}>Cancel</button>
                      <button onClick={saveContact} style={btnPrimary}>{editingContactId ? 'Save Changes' : 'Add Contact'}</button>
                    </div>
                  </div>
                )}
                {(lead.contacts || []).map(c => (
                  <div key={c.id} style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--deep)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          {c.name}
                          {c.isPrimary && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--teal-dark)', background: 'var(--teal-light)', padding: '1px 6px', borderRadius: 10 }}>PRIMARY</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{c.title}</div>
                        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                          {c.email && <a href={`mailto:${c.email}`} style={{ fontSize: 12, color: 'var(--teal)' }}>✉ {c.email}</a>}
                          {c.phone && <span style={{ fontSize: 12, color: 'var(--mid)' }}>📞 {c.phone}</span>}
                          {(c.whatsapp || c.phone) && <a href={waLink(c.whatsapp || c.phone)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: '#16A34A' }}>💬 WhatsApp</a>}
                          {c.linkedin && <a href={`https://${c.linkedin}`} target="_blank" style={{ fontSize: 12, color: '#2563EB' }}>💼 LinkedIn</a>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => startEditContact(c)} style={{ ...btnSec, fontSize: 11, padding: '3px 8px' }}>Edit</button>
                        {!c.isPrimary && <button onClick={() => setPrimary(c.id)} style={{ ...btnSec, fontSize: 11, padding: '3px 8px' }}>Set Primary</button>}
                        <button onClick={() => deleteContact(c.id)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 16 }}>×</button>
                      </div>
                    </div>
                  </div>
                ))}
                {lead.contacts?.length === 0 && <div style={{ color: 'var(--muted)', fontSize: 13 }}>No contacts yet. Add one above.</div>}
              </>
            )}

            {/* STAGE HISTORY TAB */}
            {tab === 'history' && (
              <div>
                {[...(lead.stageHistory || [])].reverse().map((h, i) => {
                  const [color, bg] = STAGE_COLORS[h.stage] || ['#6B7280', '#F3F4F6']
                  return (
                    <div key={h.id} style={{ display: 'flex', gap: 12, marginBottom: 16, paddingBottom: 16, borderBottom: i < lead.stageHistory.length - 1 ? '1px solid var(--border)' : 'none' }}>
                      <div style={{ width: 10, height: 10, borderRadius: '50%', background: color, marginTop: 5, flexShrink: 0 }} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: bg, color }}>{h.stage}</span>
                          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{fmtDate(h.movedAt)} · {h.movedBy}</span>
                        </div>
                        {h.note && <div style={{ fontSize: 13, color: 'var(--mid)' }}>{h.note}</div>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Handoff Modal */}
      {showHandoff && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:200 }}>
          <div style={{ background:'var(--white)', borderRadius:12, padding:28, width:420, boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
              <h3 style={{ fontSize:16, fontWeight:700, color:'var(--deep)' }}>🔄 Hand Off Lead</h3>
              <button onClick={() => setShowHandoff(false)} style={{ background:'none', border:'none', fontSize:20, cursor:'pointer', color:'var(--muted)' }}>×</button>
            </div>
            <p style={{ fontSize:13, color:'var(--muted)', marginBottom:16 }}>
              Transfer <strong>{lead.company}</strong> to another team member. This logs an activity and changes the owner.
            </p>
            <div style={{ marginBottom:14 }}>
              <label style={labelStyle}>Transfer to</label>
              <select style={{ ...inp, width:'100%' }} value={handoffOwner} onChange={e => setHandoffOwner(e.target.value)}>
                <option value="">Select owner...</option>
                {settings?.owners.filter(o => o !== lead.owner).map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div style={{ marginBottom:16 }}>
              <label style={labelStyle}>Handoff note (optional)</label>
              <textarea style={{ ...inp, width:'100%', height:80, resize:'vertical' }}
                value={handoffNote} onChange={e => setHandoffNote(e.target.value)}
                placeholder="Context for the new owner — key contacts, where things stand, what to do next..." />
            </div>
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
              <button onClick={() => setShowHandoff(false)} style={btnSec}>Cancel</button>
              <button onClick={handoffLead} disabled={!handoffOwner} style={{ ...btnPrimary, opacity: handoffOwner ? 1 : 0.5 }}>Hand Off</button>
            </div>
          </div>
        </div>
      )}

      {/* Enrich Modal */}
      {showEnrichModal && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.4)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:200 }}>
          <div style={{ background:'var(--white)', borderRadius:12, padding:28, width:460, boxShadow:'0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
              <h3 style={{ fontSize:16, fontWeight:700, color:'var(--deep)' }}>✦ Enrich with Clay</h3>
              <button onClick={() => setShowEnrichModal(false)} style={{ background:'none', border:'none', fontSize:20, cursor:'pointer', color:'var(--muted)' }}>×</button>
            </div>
            <p style={{ fontSize:13, color:'var(--muted)', marginBottom:16, lineHeight:1.6 }}>
              Enter the company's website domain. Clay will fetch company info, headcount, and decision-maker contacts automatically.
            </p>
            <label style={labelStyle}>Company Domain</label>
            <input
              style={{ ...inp, marginBottom:16 }}
              value={enrichDomain}
              onChange={e => setEnrichDomain(e.target.value)}
              placeholder="e.g. tatamotors.com"
              autoFocus
            />
            {lead.enrichmentStatus === 'pending' && (
              <div style={{ background:'var(--amber-light)', border:'1px solid #FDE68A', borderRadius:8, padding:'10px 12px', fontSize:13, color:'#92400E', marginBottom:14 }}>
                ⏳ Enrichment queued. Claude will process this in Cowork and push the data back automatically.
              </div>
            )}
            {lead.enrichmentStatus === 'enriched' && (
              <div style={{ background:'var(--green-light)', border:'1px solid #86EFAC', borderRadius:8, padding:'10px 12px', fontSize:13, color:'#14532D', marginBottom:14 }}>
                ✓ Already enriched on {fmtDate(lead.enrichedAt)}. You can re-enrich to refresh the data.
              </div>
            )}
            <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
              <button onClick={() => setShowEnrichModal(false)} style={btnSec}>Cancel</button>
              <button onClick={requestEnrichment} disabled={enriching || !enrichDomain.trim()} style={{ ...btnPrimary, opacity: (!enrichDomain.trim() || enriching) ? 0.6 : 1 }}>
                {enriching ? 'Queuing...' : 'Queue Enrichment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function InfoRow({ label, value }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, color: 'var(--deep)' }}>{value || '—'}</div>
    </div>
  )
}

function EditField({ label, value, onChange, type = 'text', options }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={labelStyle}>{label}</label>
      {type === 'textarea'
        ? <textarea style={{ ...inp, height: 64, resize: 'vertical' }} value={value || ''} onChange={e => onChange(e.target.value)} />
        : type === 'select'
        ? <select style={inp} value={value || ''} onChange={e => onChange(e.target.value)}>
            {options?.map(o => <option key={o}>{o}</option>)}
          </select>
        : <input type={type} min={type === 'number' ? 0 : undefined} style={inp} value={value || ''} onChange={e => onChange(e.target.value)} />
      }
    </div>
  )
}

const inp = { width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const labelStyle = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }
const btnPrimary = { padding: '7px 16px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const btnSec = { padding: '7px 14px', background: 'var(--white)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
