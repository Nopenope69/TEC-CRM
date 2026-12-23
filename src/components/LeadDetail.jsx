import { useContext, useState, useEffect, useRef } from 'react'
import {
  ArrowLeft, Star, Sparkles, ArrowRightLeft, Mail, MessageCircle,
  Phone, ExternalLink, Users, Search, FileText, Repeat, StickyNote, X, AlertTriangle
} from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import { waLink, safeUrl } from '../lib/format.js'
import SubSegmentSelect from './SubSegmentSelect.jsx'
import CreatableCatalogSelect from './CreatableCatalogSelect.jsx'
import LossReasonModal from './LossReasonModal.jsx'
import ProposalPromptModal from './ProposalPromptModal.jsx'

const STAGE_COLORS = {
  'Prospected':    ['#546266', '#EFF2F0'],
  'Outreached':    ['#245873', '#EAF2F6'],
  'Connected':     ['#544B7C', '#F1EFF8'],
  'Meeting Done':  ['#2B6B73', '#E8F2F1'],
  'Site Audit':    ['#8A5616', '#FDF6EC'],
  'Proposal Sent': ['#8A5616', '#FDF6EC'],
  'Negotiation':   ['#A84638', '#FBF0EE'],
  'Pilot':         ['#386F59', '#ECF5F0'],
  'Customer':      ['#2E5B48', '#E2F0E9'],
  'Closed Lost':   ['#A84638', '#FBF0EE'],
}

const ACT_ICON_MAP = {
  'Email': Mail,
  'WhatsApp': MessageCircle,
  'Call': Phone,
  'LinkedIn': ExternalLink,
  'Meeting': Users,
  'Site Audit': Search,
  'Proposal': FileText,
  'Follow-up': Repeat,
  'Internal Note': StickyNote,
}

function ActivityIcon({ type }) {
  const Icon = ACT_ICON_MAP[type] || StickyNote
  return (
    <div style={{
      width: 30, height: 30, borderRadius: 6,
      background: 'var(--canvas)', border: '1px solid var(--border)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--tec-teal)', flexShrink: 0
    }}>
      <Icon size={14} />
    </div>
  )
}

const STAGE_PROB = {
  'Prospected': 5, 'Outreached': 10, 'Connected': 20, 'Meeting Done': 30,
  'Site Audit': 40, 'Proposal Sent': 50, 'Negotiation': 70, 'Pilot': 85, 'Customer': 100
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

function leadToForm(data) {
  if (!data) return {}
  return {
    company: data.company, website: data.website, industry: data.industry,
    size: data.size, category: data.category, product: data.product,
    tecProduct: data.tecProduct || '',
    owner: data.owner, priority: data.priority, notes: data.notes,
    expectedVolume: data.expectedVolume || '', unitPrice: data.unitPrice || '',
    dealValue: data.dealValue || '',
    nextAction: data.nextAction, nextActionDue: data.nextActionDue ? data.nextActionDue.slice(0,10) : '',
    expectedCloseDate: data.expectedCloseDate ? data.expectedCloseDate.slice(0,10) : ''
  }
}

export default function LeadDetail({ leadId, onBack }) {
  const { leads, upsertLead, settings, owner: currentOwner, showToast } = useContext(AppContext)
  const initialLead = leads?.find(l => l.id === leadId) || null
  const [lead, setLead] = useState(initialLead)
  const [tab, setTab] = useState('activity')
  const [editing, setEditing] = useState(false)
  const editingRef = useRef(false)
  const [form, setForm] = useState(() => leadToForm(initialLead))
  const [actForm, setActForm] = useState({ type: 'Email', note: '', subject: '', contactId: '', date: new Date().toISOString().slice(0,16) })
  const [showActForm, setShowActForm] = useState(false)
  const [showAddContact, setShowAddContact] = useState(false)
  const [editingContactId, setEditingContactId] = useState(null) // null = adding a new contact
  const [contactForm, setContactForm] = useState({ name:'', title:'', email:'', phone:'', whatsapp:'', linkedin:'', isPrimary: false })
  const [stageNote, setStageNote] = useState('')
  const [changingStage, setChangingStage] = useState(false)
  const [showLossModal, setShowLossModal] = useState(false)
  const [proposalTarget, setProposalTarget] = useState(null)
  const [showEnrichModal, setShowEnrichModal] = useState(false)
  const [enrichDomain, setEnrichDomain] = useState('')
  const [enriching, setEnriching] = useState(false)
  const [showHandoff, setShowHandoff] = useState(false)
  const [handoffOwner, setHandoffOwner] = useState('')
  const [handoffNote, setHandoffNote] = useState('')
  const [savingLead, setSavingLead] = useState(false)
  const [loggingAct, setLoggingAct] = useState(false)
  const [savingContact, setSavingContact] = useState(false)
  const [handingOff, setHandingOff] = useState(false)
  const savingLeadRef = useRef(false)
  const loggingActRef = useRef(false)
  const savingContactRef = useRef(false)
  const handingOffRef = useRef(false)

  useEffect(() => { editingRef.current = editing }, [editing])

  function applyLead(data, { syncForm = !editingRef.current } = {}) {
    if (!data) return
    setLead(data)
    if (syncForm) setForm(leadToForm(data))
    if (upsertLead) upsertLead(data)
  }

  async function togglePin() {
    if (!lead) return
    const prevLead = lead
    const nextPinned = !lead.pinned
    applyLead({ ...lead, pinned: nextPinned }, { syncForm: false })
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: lead.version, pinned: nextPinned })
      })
      applyLead(updated, { syncForm: false })
    } catch (err) {
      if (err.status === 409 && err.data?.current) applyLead(err.data.current, { syncForm: false })
      else applyLead(prevLead, { syncForm: false })
      if (showToast) showToast(err.message)
    }
  }

  async function load() {
    if (!leadId) return
    try {
      const data = await apiFetch(`/api/leads/${leadId}`)
      applyLead(data)
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  useEffect(() => {
    let cancelled = false
    setEditing(false)
    editingRef.current = false
    const cached = leads?.find(l => l.id === leadId) || null
    if (cached) {
      setLead(cached)
      setForm(leadToForm(cached))
    } else {
      setLead(null)
    }
    if (!leadId) return
    apiFetch(`/api/leads/${leadId}`)
      .then(data => {
        if (!cancelled) applyLead(data)
      })
      .catch(err => {
        if (!cancelled && showToast) showToast(err.message)
      })
    return () => { cancelled = true }
  }, [leadId])

  if (!lead) return <div style={{ padding: 40, color: 'var(--muted)' }}>Loading...</div>

  const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
  const [stageColor, stageBg] = STAGE_COLORS[lead.stage] || ['#6B7280', '#F3F4F6']

  async function saveField() {
    if (savingLeadRef.current) return
    savingLeadRef.current = true
    setSavingLead(true)
    const prevLead = lead
    const payload = {
      ...form,
      version: lead.version,
      nextActionDue: form.nextActionDue ? new Date(form.nextActionDue).toISOString() : null
    }
    const vol = Number(form.expectedVolume)
    const price = Number(form.unitPrice)
    const optimisticDealValue = (vol > 0 && price > 0) ? vol * price : ''
    const optimisticLead = {
      ...lead,
      ...payload,
      dealValue: (form.expectedVolume !== '' || form.unitPrice !== '') ? optimisticDealValue : (form.dealValue || ''),
      updatedAt: new Date().toISOString()
    }
    setEditing(false)
    editingRef.current = false
    applyLead(optimisticLead, { syncForm: true })
    if (showToast) showToast('Lead saved')
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      applyLead(updated, { syncForm: true })
    } catch (err) {
      if (err.status === 409 && err.data?.current) {
        applyLead(err.data.current, { syncForm: true })
      } else {
        applyLead(prevLead, { syncForm: true })
      }
      if (showToast) showToast(err.message)
    } finally {
      savingLeadRef.current = false
      setSavingLead(false)
    }
  }

  async function moveStage(newStage, extra = {}) {
    const prevLead = lead
    const prevStage = lead.stage
    const noteToSend = stageNote
    const now = new Date().toISOString()
    setChangingStage(false)
    setStageNote('')
    applyLead({
      ...lead,
      stage: newStage,
      ...extra,
      updatedAt: now,
      stageHistory: [
        ...(lead.stageHistory || []),
        { id: 'tmp-sh-' + Date.now(), stage: newStage, movedAt: now, movedBy: currentOwner, note: noteToSend || '' }
      ]
    }, { syncForm: false })
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: prevLead.version, stage: newStage, movedBy: currentOwner, stageNote: noteToSend, ...extra })
      })
      applyLead(updated, { syncForm: false })
      if (showToast) {
        showToast(`Moved ${prevLead.company} → ${newStage}`, async () => {
          const reverted = await apiFetch(`/api/leads/${prevLead.id}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: updated.version, stage: prevStage, movedBy: currentOwner, stageNote: 'Undo stage move' })
          })
          applyLead(reverted, { syncForm: false })
        })
      }
    } catch (err) {
      if (err.status === 409 && err.data?.current) applyLead(err.data.current, { syncForm: false })
      else applyLead(prevLead, { syncForm: false })
      if (showToast) showToast(err.message)
    }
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
    if (!actForm.note.trim() || loggingActRef.current) return
    loggingActRef.current = true
    setLoggingAct(true)
    const draft = { ...actForm }
    const tempId = 'tmp-act-' + Date.now()
    const isoDate = new Date(draft.date).toISOString()
    const tempAct = {
      id: tempId,
      type: draft.type,
      note: draft.note,
      subject: draft.subject,
      contactId: draft.contactId,
      owner: currentOwner,
      date: isoDate,
      createdAt: new Date().toISOString()
    }
    setActForm({ type: 'Email', note: '', subject: '', contactId: '', date: new Date().toISOString().slice(0,16) })
    setShowActForm(false)
    setLead(curr => {
      if (!curr) return curr
      const next = { ...curr, updatedAt: new Date().toISOString(), activities: [...(curr.activities || []), tempAct] }
      if (upsertLead) upsertLead(next)
      return next
    })
    if (showToast) showToast('Activity logged')
    try {
      const created = await apiFetch(`/api/leads/${lead.id}/activities`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, owner: currentOwner, date: isoDate })
      })
      setLead(curr => {
        if (!curr) return curr
        const next = {
          ...curr,
          version: (curr.version || 1) + 1,
          activities: (curr.activities || []).map(a => a.id === tempId ? created : a)
        }
        if (upsertLead) upsertLead(next)
        return next
      })
    } catch (err) {
      setLead(curr => {
        if (!curr) return curr
        const next = { ...curr, activities: (curr.activities || []).filter(a => a.id !== tempId) }
        if (upsertLead) upsertLead(next)
        return next
      })
      setActForm(draft)
      setShowActForm(true)
      if (showToast) showToast(err.message)
    } finally {
      loggingActRef.current = false
      setLoggingAct(false)
    }
  }

  async function requestEnrichment() {
    setEnriching(true)
    try {
      await apiFetch(`/api/leads/${lead.id}/enrich-request`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: enrichDomain })
      })
      setShowEnrichModal(false)
      applyLead({
        ...lead,
        enrichmentStatus: 'pending',
        enrichmentDomain: enrichDomain || lead.website || '',
        updatedAt: new Date().toISOString()
      }, { syncForm: false })
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      setEnriching(false)
    }
  }

  async function handoffLead() {
    if (!handoffOwner || handingOffRef.current) return
    handingOffRef.current = true
    setHandingOff(true)
    const prevLead = lead
    const targetOwner = handoffOwner
    const noteText = `Lead handed off from ${lead.owner} to ${targetOwner}.${handoffNote ? ' Note: ' + handoffNote : ''}`
    const now = new Date().toISOString()
    const tempActId = 'tmp-ho-' + Date.now()
    const tempAct = { id: tempActId, type: 'Internal Note', owner: currentOwner, date: now, createdAt: now, note: noteText }
    setShowHandoff(false)
    setHandoffOwner('')
    setHandoffNote('')
    applyLead({
      ...lead,
      owner: targetOwner,
      updatedAt: now,
      activities: [...(lead.activities || []), tempAct]
    })
    if (showToast) showToast(`Handed off to ${targetOwner}`)
    try {
      const [updated, createdAct] = await Promise.all([
        apiFetch(`/api/leads/${prevLead.id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: prevLead.version, owner: targetOwner })
        }),
        apiFetch(`/api/leads/${prevLead.id}/activities`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'Internal Note', owner: currentOwner, date: now, note: noteText })
        })
      ])
      setLead(curr => {
        if (!curr) return curr
        const mergedActs = (curr.activities || []).map(a => a.id === tempActId ? createdAct : a)
        const next = { ...updated, version: Math.max((updated.version || 1) + 1, (curr.version || 1) + 1), activities: mergedActs }
        if (upsertLead) upsertLead(next)
        return next
      })
    } catch (err) {
      if (err.status === 409 && err.data?.current) applyLead(err.data.current)
      else applyLead(prevLead)
      if (showToast) showToast(err.message)
    } finally {
      handingOffRef.current = false
      setHandingOff(false)
    }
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
    const prevLead = lead
    applyLead({
      ...lead,
      updatedAt: new Date().toISOString(),
      activities: (lead.activities || []).filter(a => a.id !== actId)
    }, { syncForm: false })
    if (String(actId).startsWith('tmp-act-')) return
    try {
      await apiFetch(`/api/leads/${lead.id}/activities/${actId}`, { method: 'DELETE' })
      setLead(curr => {
        if (!curr) return curr
        const next = { ...curr, version: (curr.version || 1) + 1 }
        if (upsertLead) upsertLead(next)
        return next
      })
    } catch (err) {
      applyLead(prevLead, { syncForm: false })
      if (showToast) showToast(err.message)
    }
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
    if (!contactForm.name.trim() || savingContactRef.current) return
    savingContactRef.current = true
    setSavingContact(true)
    const isEdit = Boolean(editingContactId)
    const url = isEdit ? `/api/leads/${lead.id}/contacts/${editingContactId}` : `/api/leads/${lead.id}/contacts`
    try {
      const saved = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm)
      })
      const baseContacts = (lead.contacts || []).map(c => saved.isPrimary ? { ...c, isPrimary: false } : c)
      const nextContacts = isEdit
        ? baseContacts.map(c => c.id === saved.id ? saved : c)
        : [...baseContacts, saved]
      cancelContactForm()
      applyLead({
        ...lead,
        version: (lead.version || 1) + 1,
        updatedAt: new Date().toISOString(),
        contacts: nextContacts
      }, { syncForm: false })
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      savingContactRef.current = false
      setSavingContact(false)
    }
  }

  async function deleteContact(cId) {
    if (!window.confirm('Remove this contact?')) return
    try {
      await apiFetch(`/api/leads/${lead.id}/contacts/${cId}`, { method: 'DELETE' })
      applyLead({
        ...lead,
        version: (lead.version || 1) + 1,
        updatedAt: new Date().toISOString(),
        contacts: (lead.contacts || []).filter(c => c.id !== cId)
      }, { syncForm: false })
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  async function setPrimary(cId) {
    try {
      await apiFetch(`/api/leads/${lead.id}/contacts/${cId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPrimary: true })
      })
      applyLead({
        ...lead,
        version: (lead.version || 1) + 1,
        updatedAt: new Date().toISOString(),
        contacts: (lead.contacts || []).map(c => ({ ...c, isPrimary: c.id === cId }))
      }, { syncForm: false })
    } catch (err) {
      if (showToast) showToast(err.message)
    }
  }

  const sortedActivities = [...(lead.activities || [])].sort((a,b) => new Date(b.date) - new Date(a.date))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Header */}
      <div style={{ padding: '14px 24px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" onClick={onBack} style={{ background: 'none', border: 'none', color: 'var(--tec-teal)', fontSize: 13, fontWeight: 600, padding: '4px 0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ArrowLeft size={15} /> Back
        </button>
        <button type="button" onClick={togglePin} style={{ background: 'none', border: 'none', color: lead.pinned ? 'var(--warning)' : '#C5CFD2', padding: 2, display: 'inline-flex' }} title={lead.pinned ? 'Unpin from priority' : 'Mark as priority'}>
          <Star size={18} fill={lead.pinned ? 'var(--warning)' : 'none'} />
        </button>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink)' }}>{lead.company}</h2>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 9px', borderRadius: 4, background: stageBg, color: stageColor }}>{lead.stage}</span>
            {lead.source === 'inbound' && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--purple)', background: 'var(--purple-light)', padding: '2px 7px', borderRadius: 4 }}>INBOUND</span>}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
            {[lead.category, lead.product, lead.tecProduct].filter(Boolean).join(' · ')} · Owner: {lead.owner}
            {primary && ` · ${primary.name}${primary.title ? `, ${primary.title}` : ''}`}
          </div>
        </div>
        {!editing
          ? <button type="button" onClick={() => setEditing(true)} style={btnSec}>Edit</button>
          : <><button type="button" onClick={saveField} disabled={savingLead} style={{ ...btnPrimary, opacity: savingLead ? 0.6 : 1 }}>{savingLead ? 'Saving...' : 'Save'}</button><button type="button" onClick={() => setEditing(false)} disabled={savingLead} style={btnSec}>Cancel</button></>
        }
        <button type="button" onClick={() => { setEnrichDomain(lead.website || ''); setShowEnrichModal(true) }} style={{
          ...btnSec,
          display: 'inline-flex', alignItems: 'center', gap: 5,
          color: lead.enrichmentStatus === 'enriched' ? 'var(--success)' : lead.enrichmentStatus === 'pending' ? 'var(--warning)' : 'var(--tec-teal)',
          border: `1px solid ${lead.enrichmentStatus === 'enriched' ? '#B9D6C6' : lead.enrichmentStatus === 'pending' ? '#E5C79C' : '#B7D4D1'}`,
        }}>
          <Sparkles size={13} />
          {lead.enrichmentStatus === 'enriched' ? 'Enriched' : lead.enrichmentStatus === 'pending' ? 'Enriching...' : 'Enrich with Clay'}
        </button>
        <button type="button" onClick={() => { setHandoffOwner(''); setShowHandoff(true) }} style={{ ...btnSec, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <ArrowRightLeft size={13} /> Hand Off
        </button>
        {lead.stage !== 'Closed Lost' ? (
          <button onClick={() => setShowLossModal(true)} style={{ ...btnSec, fontSize: 12, color: '#B91C1C', borderColor: '#FECACA' }}>Mark Lost</button>
        ) : (
          <button onClick={() => {
            const prev = [...(lead.stageHistory || [])].reverse().find(s => s.stage !== 'Closed Lost')?.stage || settings?.stages?.[0] || 'Prospected'
            moveStage(prev)
          }} style={{ ...btnSec, fontSize: 12, color: 'var(--teal-dark)', borderColor: 'var(--teal)' }}>↺ Reopen Deal</button>
        )}
        <button onClick={() => setChangingStage(true)} style={{ ...btnPrimary, background: stageColor }}>Move Stage →</button>
      </div>

      {/* Closed Lost banner */}
      {lead.stage === 'Closed Lost' && (
        <div style={{ background: '#FEF2F2', borderBottom: '1px solid #FECACA', padding: '10px 24px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <span style={{ fontWeight: 700, color: '#B91C1C' }}>Closed Lost: {lead.lossReason || 'Other'}</span>
          {lead.lossNote && <span style={{ color: '#7F1D1D' }}>— {lead.lossNote}</span>}
        </div>
      )}

      {/* Stage mover */}
      {changingStage && (
        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--teal-dark)' }}>Move to:</span>
          {settings?.stages.filter(s => s !== lead.stage).map(s => (
            <button key={s} onClick={() => {
              if ((s === 'Proposal Sent' || s === 'Negotiation') && (!lead.dealValue || !lead.expectedCloseDate)) {
                setProposalTarget(s)
              } else {
                moveStage(s)
              }
            }} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--teal)', background: 'var(--white)', color: 'var(--teal-dark)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{s}</button>
          ))}
          <input placeholder="Note (optional)..." value={stageNote} onChange={e => setStageNote(e.target.value)}
            style={{ flex: 1, minWidth: 160, padding: '5px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13 }} />
          <button onClick={() => setChangingStage(false)} style={{ ...btnSec, padding: '5px 10px' }}>Cancel</button>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }} className="tec-detail-body">
        {/* Left: editable fields */}
        <div style={{ width: 300, borderRight: '1px solid var(--border)', padding: '20px 20px', flexShrink: 0, overflowY: 'auto', minHeight: 0 }} className="tec-detail-left">
          {editing ? (
            <>
              <EditField label="Company" value={form.company} onChange={v => setForm(f=>({...f, company:v}))} />
              <EditField label="Website" value={form.website} onChange={v => setForm(f=>({...f, website:v}))} />
              <EditField label="Industry" value={form.industry} onChange={v => setForm(f=>({...f, industry:v}))} />
              <EditField label="Size" type="select" value={form.size} onChange={v => setForm(f=>({...f, size:v}))} options={['','1-50','50-200','200-500','500-1000','1000-5000','5000-10000','10000+']} />
              <EditField label="Business Line" type="select" value={form.category} onChange={v => setForm(f=>({...f, category:v}))} options={settings?.categories} />
              <div style={{ marginBottom: 12 }}>
                <label style={labelStyle}>Sub-Segment</label>
                <SubSegmentSelect category={form.category} value={form.product} onChange={v => setForm(f=>({...f, product:v}))} style={inp} />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={labelStyle}>Product / Model</label>
                <CreatableCatalogSelect
                  catalog="productsByCategory"
                  category={form.category}
                  value={form.tecProduct}
                  onChange={v => setForm(f=>({...f, tecProduct:v}))}
                  placeholder="Select product / model..."
                  addPlaceholder="Enter custom product..."
                  style={inp}
                />
              </div>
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
              <InfoRow label="Business Line" value={lead.category} />
              <InfoRow label="Sub-Segment" value={lead.product} />
              <InfoRow label="Product / Model" value={lead.tecProduct} />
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
              {safeUrl(lead.website) && <InfoRow label="Website" value={<a href={safeUrl(lead.website)} target="_blank" rel="noreferrer" style={{ color: 'var(--teal)' }}>{lead.website}</a>} />}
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
        <div className="tec-detail-right" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Tabs */}
          <div style={{ display: 'flex', flexShrink: 0, borderBottom: '1px solid var(--border)', background: 'var(--white)', padding: '0 20px' }}>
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

          <div className="tec-detail-right-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px' }}>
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
                      <button type="button" onClick={() => setShowActForm(false)} disabled={loggingAct} style={btnSec}>Cancel</button>
                      <button type="button" onClick={logActivity} disabled={loggingAct || !actForm.note.trim()} style={{ ...btnPrimary, opacity: (loggingAct || !actForm.note.trim()) ? 0.6 : 1, cursor: (loggingAct || !actForm.note.trim()) ? 'not-allowed' : 'pointer' }}>{loggingAct ? 'Saving...' : 'Log Activity'}</button>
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
                        <ActivityIcon type={act.type} />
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
                      <button type="button" onClick={cancelContactForm} disabled={savingContact} style={btnSec}>Cancel</button>
                      <button type="button" onClick={saveContact} disabled={savingContact || !contactForm.name.trim()} style={{ ...btnPrimary, opacity: (savingContact || !contactForm.name.trim()) ? 0.6 : 1 }}>{savingContact ? 'Saving...' : (editingContactId ? 'Save Changes' : 'Add Contact')}</button>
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
                          {c.phone && <span style={{ fontSize: 12, color: 'var(--mid)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Phone size={12} /> {c.phone}</span>}
                          {(c.whatsapp || c.phone) && <a href={waLink(c.whatsapp || c.phone)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><MessageCircle size={12} /> WhatsApp</a>}
                          {safeUrl(c.linkedin) && <a href={safeUrl(c.linkedin)} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--blue)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><ExternalLink size={12} /> LinkedIn</a>}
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
              <button type="button" onClick={() => setShowHandoff(false)} disabled={handingOff} style={btnSec}>Cancel</button>
              <button type="button" onClick={handoffLead} disabled={!handoffOwner || handingOff} style={{ ...btnPrimary, opacity: (!handoffOwner || handingOff) ? 0.5 : 1 }}>{handingOff ? 'Handing Off...' : 'Hand Off'}</button>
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
      {showLossModal && (
        <LossReasonModal
          lead={lead}
          reasons={settings?.lossReasons}
          onCancel={() => setShowLossModal(false)}
          onConfirm={async (lossReason, lossNote) => {
            await moveStage('Closed Lost', { lossReason, lossNote })
            setShowLossModal(false)
          }}
        />
      )}
      {proposalTarget && (
        <ProposalPromptModal
          lead={lead}
          targetStage={proposalTarget}
          onCancel={() => setProposalTarget(null)}
          onSkip={async () => {
            const target = proposalTarget
            setProposalTarget(null)
            await moveStage(target)
          }}
          onConfirm={async (patch) => {
            const target = proposalTarget
            setProposalTarget(null)
            await moveStage(target, patch)
          }}
        />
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

function EditField({ label, value, onChange, type = 'text', options, list }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={labelStyle}>{label}</label>
      {type === 'textarea'
        ? <textarea style={{ ...inp, height: 64, resize: 'vertical' }} value={value || ''} onChange={e => onChange(e.target.value)} />
        : type === 'select'
        ? <select style={inp} value={value || ''} onChange={e => onChange(e.target.value)}>
            {options?.map(o => <option key={o}>{o}</option>)}
          </select>
        : <input type={type} list={list} min={type === 'number' ? 0 : undefined} style={inp} value={value || ''} onChange={e => onChange(e.target.value)} />
      }
    </div>
  )
}

const inp = { width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const labelStyle = { display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }
const btnPrimary = { padding: '7px 16px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const btnSec = { padding: '7px 14px', background: 'var(--white)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
