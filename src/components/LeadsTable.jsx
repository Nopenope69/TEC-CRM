import { useContext, useState, useEffect } from 'react'
import { Star, Trash2, Clock, Plus, X, RotateCcw } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import AddLeadModal from './AddLeadModal.jsx'
import ExportButton from './ExportButton.jsx'

const STAGE_CHIP = {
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

function stageChip(stage) {
  const [color, bg] = STAGE_CHIP[stage] || ['#546266', '#EFF2F0']
  return { fontSize: 11.5, fontWeight: 600, padding: '2px 8px', borderRadius: 4, background: bg, color, display: 'inline-block', whiteSpace: 'nowrap' }
}

function daysSince(dateStr) {
  if (!dateStr) return null
  return Math.floor((Date.now() - new Date(dateStr)) / (1000 * 60 * 60 * 24))
}

// Whole-days until a due date (negative = overdue). null if no date.
function daysUntil(dateStr) {
  if (!dateStr) return null
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const due = new Date(dateStr); due.setHours(0, 0, 0, 0)
  return Math.round((due - today) / (1000 * 60 * 60 * 24))
}
// "Due soon" = overdue or due within 3 days
function isDueSoon(dateStr) {
  const d = daysUntil(dateStr)
  return d !== null && d <= 3
}
function fmtDue(dateStr) {
  const d = daysUntil(dateStr)
  if (d === null) return null
  if (d < 0) return `${Math.abs(d)}d overdue`
  if (d === 0) return 'Today'
  if (d === 1) return 'Tomorrow'
  return `in ${d}d`
}
function dueColor(dateStr) {
  const d = daysUntil(dateStr)
  if (d === null) return 'var(--muted)'
  if (d < 0) return 'var(--red)'
  if (d <= 3) return '#B45309'
  return 'var(--mid)'
}

function fmtValue(v) {
  if (!v || isNaN(v)) return null
  const n = Number(v)
  if (n >= 10000000) return `₹${(n/10000000).toFixed(1)}Cr`
  if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

export default function LeadsTable() {
  const { leads, upsertLead, removeLead, settings, currentUser, openLead, refresh, showToast } = useContext(AppContext)
  const [search, setSearch] = useState('')
  const [filterStage, setFilterStage] = useState('All')
  const [filterOwner, setFilterOwner] = useState('All')
  const [filterCat, setFilterCat] = useState('All')
  const [filterProd, setFilterProd] = useState('All')
  const [filterTecProd, setFilterTecProd] = useState('All')
  const [sortBy, setSortBy] = useState('updatedAt')
  const [sortDir, setSortDir] = useState('desc')
  const [showAdd, setShowAdd] = useState(false)
  const [priorityOnly, setPriorityOnly] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  const [trashLeads, setTrashLeads] = useState([])
  const [trashLoading, setTrashLoading] = useState(false)
  const [restoringBackup, setRestoringBackup] = useState(false)

  const isAdmin = currentUser?.role === 'admin' || !currentUser
  const hasNexilon = leads.some(l => l.company?.toLowerCase() === 'nexilon') || trashLeads.some(l => l.company?.toLowerCase() === 'nexilon')

  async function loadTrash() {
    setTrashLoading(true)
    try {
      const res = await apiFetch('/api/leads/trash')
      setTrashLeads(res.leads || [])
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      setTrashLoading(false)
    }
  }

  useEffect(() => {
    if (showTrash) loadTrash()
  }, [showTrash])

  async function restoreFromTrash(lead) {
    setTrashLeads(prev => prev.filter(l => l.id !== lead.id))
    try {
      const res = await apiFetch(`/api/leads/${lead.id}/restore`, { method: 'POST' })
      if (res?.lead) upsertLead(res.lead)
      if (showToast) showToast(`Restored ${lead.company}`)
    } catch (err) {
      loadTrash()
      if (showToast) showToast(err.message)
    }
  }

  async function deleteForever(lead) {
    if (!window.confirm(`Permanently delete ${lead.company}? This cannot be undone.`)) return
    setTrashLeads(prev => prev.filter(l => l.id !== lead.id))
    try {
      await apiFetch(`/api/leads/${lead.id}/permanent`, { method: 'DELETE' })
      if (showToast) showToast(`Permanently deleted ${lead.company}`)
    } catch (err) {
      loadTrash()
      if (showToast) showToast(err.message)
    }
  }

  async function recoverNexilon() {
    setRestoringBackup(true)
    try {
      const res = await apiFetch('/api/admin/restore-from-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company: 'Nexilon' })
      })
      if (res?.lead) upsertLead(res.lead)
      if (showToast) showToast('Restored Nexilon to All Leads')
      setShowTrash(false)
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      setRestoringBackup(false)
    }
  }

  async function togglePin(e, lead) {
    e.stopPropagation()
    const prevLead = lead
    upsertLead({ ...lead, pinned: !lead.pinned })
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: lead.version, pinned: !lead.pinned })
      })
      upsertLead(updated)
    } catch (err) {
      if (err.status === 409 && err.data?.current) upsertLead(err.data.current)
      else upsertLead(prevLead)
      if (showToast) showToast(err.message)
    }
  }

  // Bulk selection
  const [selected, setSelected] = useState(new Set())
  const [bulkStage, setBulkStage] = useState('')
  const [bulkOwner, setBulkOwner] = useState('')
  const [bulkWorking, setBulkWorking] = useState(false)

  // Sub-segment and Product/Model options follow the selected Business Line
  const productOptions = [...new Set(
    leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.product).filter(Boolean)
  )].sort()

  const tecProductOptions = [...new Set([
    ...(filterCat === 'All'
      ? Object.values(settings?.productsByCategory || {}).flat()
      : (settings?.productsByCategory?.[filterCat] || [])),
    ...leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.tecProduct).filter(Boolean)
  ])].sort()

  const filtered = leads
    .filter(l => {
      if (search) {
        const q = search.toLowerCase()
        const matchCompany = l.company?.toLowerCase().includes(q)
        const matchProduct = l.product?.toLowerCase().includes(q)
        const matchTecProduct = l.tecProduct?.toLowerCase().includes(q)
        const matchContact = l.contacts?.some(c => c.name?.toLowerCase().includes(q))
        const matchNotes = l.notes?.toLowerCase().includes(q)
        if (!matchCompany && !matchProduct && !matchTecProduct && !matchContact && !matchNotes) return false
      }
      if (filterStage !== 'All' && l.stage !== filterStage) return false
      if (filterOwner !== 'All' && l.owner !== filterOwner) return false
      if (filterCat !== 'All' && l.category !== filterCat) return false
      if (filterProd !== 'All' && l.product !== filterProd) return false
      if (filterTecProd !== 'All' && l.tecProduct !== filterTecProd) return false
      if (priorityOnly && !l.pinned) return false
      return true
    })
    .sort((a, b) => {
      // Tier 1: pinned/priority leads always float to the very top
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      // Tier 2: due-soon (overdue or <=3 days) sit just below pinned
      const aDue = isDueSoon(a.nextActionDue), bDue = isDueSoon(b.nextActionDue)
      if (aDue !== bDue) return aDue ? -1 : 1
      // Among due-soon leads, soonest (most overdue) first
      if (aDue && bDue) {
        const da = daysUntil(a.nextActionDue), db = daysUntil(b.nextActionDue)
        if (da !== db) return da - db
      }
      let av = a[sortBy], bv = b[sortBy]
      if (sortBy === 'company') { av = av?.toLowerCase(); bv = bv?.toLowerCase() }
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ? 1 : -1
      return 0
    })

  const allFilteredIds = filtered.map(l => l.id)
  const allSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selected.has(id))

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set())
    } else {
      setSelected(new Set(allFilteredIds))
    }
  }

  function toggleOne(id) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function toggleSort(col) {
    if (sortBy === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortBy(col); setSortDir('asc') }
  }

  function sortIcon(col) {
    if (sortBy !== col) return ' ↕'
    return sortDir === 'asc' ? ' ↑' : ' ↓'
  }

  async function deleteLead(e, id) {
    e.stopPropagation()
    if (!window.confirm('Move this lead to Trash? You can recover it within 15 days.')) return
    const snapshot = leads.find(l => l.id === id)
    removeLead(id)
    try {
      await apiFetch(`/api/leads/${id}`, { method: 'DELETE' })
      if (showToast && snapshot) {
        showToast(`Moved ${snapshot.company} to Trash (15d recovery)`, async () => {
          const res = await apiFetch(`/api/leads/${id}/restore`, { method: 'POST' })
          if (res?.lead) upsertLead(res.lead)
        })
      }
    } catch (err) {
      if (snapshot) upsertLead(snapshot)
      if (showToast) showToast(err.message)
    }
  }

  async function bulkAction(action) {
    if (selected.size === 0) return
    const ids = [...selected]
    const snapshots = ids.map(id => leads.find(l => l.id === id)).filter(Boolean)
    try {
      if (action === 'delete') {
        if (!window.confirm(`Move ${ids.length} leads to Trash? You can recover them within 15 days.`)) return
        setBulkWorking(true)
        ids.forEach(id => removeLead(id))
        setSelected(new Set())
        await Promise.all(ids.map(id => apiFetch(`/api/leads/${id}`, { method: 'DELETE' })))
        setBulkWorking(false)
        if (showToast) showToast(`Moved ${ids.length} leads to Trash (15d recovery)`)
        return
      }

      if (action === 'stage' && bulkStage) {
        setBulkWorking(true)
        snapshots.forEach(l => upsertLead({ ...l, stage: bulkStage }))
        const updatedList = await Promise.all(ids.map(id => apiFetch(`/api/leads/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage: bulkStage, movedBy: 'Bulk action', stageNote: 'Bulk stage move' })
        })))
        updatedList.forEach(u => upsertLead(u))
        setSelected(new Set())
        setBulkStage('')
        setBulkWorking(false)
        if (showToast) showToast(`Moved ${updatedList.length} leads → ${bulkStage}`)
        return
      }

      if (action === 'owner' && bulkOwner) {
        setBulkWorking(true)
        snapshots.forEach(l => upsertLead({ ...l, owner: bulkOwner }))
        const updatedList = await Promise.all(ids.map(id => apiFetch(`/api/leads/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ owner: bulkOwner })
        })))
        updatedList.forEach(u => upsertLead(u))
        setSelected(new Set())
        setBulkOwner('')
        setBulkWorking(false)
        if (showToast) showToast(`Reassigned ${updatedList.length} leads → ${bulkOwner}`)
      }
    } catch (err) {
      setBulkWorking(false)
      snapshots.forEach(s => upsertLead(s))
      refresh()
      if (showToast) showToast(err.message)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: 'var(--canvas)' }}>
      {/* Header + Toolbar */}
      <div style={{ flexShrink: 0, padding: '18px 24px 14px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: showTrash ? 0 : 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              COMMERCIAL / {showTrash ? 'TRASH (15-DAY RECOVERY)' : 'REGISTER'}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.02em' }}>{showTrash ? 'Recently deleted' : 'All leads'}</h1>
              <span className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{showTrash ? `${trashLeads.length} in trash` : `${filtered.length} records`}</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => setShowTrash(v => !v)}
              className="tec-btn-secondary"
              style={showTrash ? { background: 'var(--teal-tint)', borderColor: 'var(--tec-teal)', color: 'var(--tec-teal)' } : {}}
            >
              {showTrash ? <><RotateCcw size={14} /> Back to leads</> : <><Trash2 size={14} /> Trash</>}
            </button>
            {!showTrash && <ExportButton />}
            {!showTrash && (
              <button type="button" onClick={() => setShowAdd(true)} className="tec-btn-primary">
                <Plus size={15} strokeWidth={2.2} />
                New lead
              </button>
            )}
          </div>
        </div>

        {!showTrash && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Search company, contact, notes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="tec-input"
            style={{ width: 230 }}
          />
          <select aria-label="Filter by stage" value={filterStage} onChange={e => setFilterStage(e.target.value)} className="tec-input">
            <option value="All">All stages</option>
            {settings?.stages.map(s => <option key={s}>{s}</option>)}
            {!settings?.stages?.includes('Closed Lost') && <option>Closed Lost</option>}
          </select>
          <select aria-label="Filter by owner" value={filterOwner} onChange={e => setFilterOwner(e.target.value)} className="tec-input">
            <option value="All">All owners</option>
            {settings?.owners.map(o => <option key={o}>{o}</option>)}
          </select>
          <select aria-label="Filter by category" value={filterCat} onChange={e => { setFilterCat(e.target.value); setFilterProd('All'); setFilterTecProd('All') }} className="tec-input">
            <option value="All">All categories</option>
            {settings?.categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <select aria-label="Filter by sub-segment" value={filterProd} onChange={e => setFilterProd(e.target.value)} className="tec-input" style={{ maxWidth: 185 }}>
            <option value="All">All sub-segments</option>
            {productOptions.map(p => <option key={p}>{p}</option>)}
          </select>
          <select aria-label="Filter by product" value={filterTecProd} onChange={e => setFilterTecProd(e.target.value)} className="tec-input" style={{ maxWidth: 175 }}>
            <option value="All">All products</option>
            {tecProductOptions.map(p => <option key={p}>{p}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setPriorityOnly(v => !v)}
            className="tec-btn-secondary"
            style={{
              color: priorityOnly ? 'var(--warning)' : 'var(--muted)',
              background: priorityOnly ? 'var(--warning-light)' : 'var(--surface)',
              borderColor: priorityOnly ? 'var(--warning)' : 'var(--border)'
            }}
            title="Show only priority (starred) leads"
          >
            <Star size={13} fill={priorityOnly ? 'var(--warning)' : 'none'} /> Priority
          </button>
          {(search || filterStage !== 'All' || filterOwner !== 'All' || filterCat !== 'All' || filterProd !== 'All' || filterTecProd !== 'All' || priorityOnly) && (
            <button
              type="button"
              onClick={() => { setSearch(''); setFilterStage('All'); setFilterOwner('All'); setFilterCat('All'); setFilterProd('All'); setFilterTecProd('All'); setPriorityOnly(false) }}
              style={{ background: 'none', border: 'none', color: 'var(--tec-teal)', fontSize: 12.5, fontWeight: 600 }}
            >
              Clear filters
            </button>
          )}
        </div>
        )}
      </div>

      {showTrash ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 24px' }}>
          {isAdmin && !hasNexilon && (
            <div className="tec-card" style={{ padding: '12px 16px', marginBottom: 14, background: 'var(--teal-tint)', borderColor: '#B7D4D1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, color: 'var(--ink)' }}>
                <strong>Nexilon</strong> was found in the backup snapshot (<code>db.json</code> — ESS · C&amp;I Energy · Connected · Rahul). Restore it directly to your live CRM?
              </div>
              <button type="button" onClick={recoverNexilon} disabled={restoringBackup} className="tec-btn-primary" style={{ fontSize: 12.5 }}>
                <RotateCcw size={13} /> {restoringBackup ? 'Restoring...' : 'Restore Nexilon'}
              </button>
            </div>
          )}
          <div className="tec-card" style={{ overflow: 'hidden' }}>
            {trashLoading ? (
              <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>Loading Trash...</div>
            ) : trashLeads.length === 0 ? (
              <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Trash is empty. Deleted leads stay here for 15 days before permanent removal.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#FAFBF9', borderBottom: '1px solid var(--border)' }}>
                      <th style={th}>Company</th>
                      <th style={th}>Business Line</th>
                      <th style={th}>Stage</th>
                      <th style={th}>Owner</th>
                      <th style={th}>Deleted</th>
                      <th style={th}>Recovery Window</th>
                      <th style={{ ...th, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trashLeads.map(lead => (
                      <tr key={lead.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={td}>
                          <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{lead.company}</div>
                          {lead.product && <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{lead.product}</div>}
                        </td>
                        <td style={td}>{lead.category || '—'}</td>
                        <td style={td}><span style={stageChip(lead.stage)}>{lead.stage}</span></td>
                        <td style={{ ...td, color: 'var(--mid)' }}>{lead.owner}</td>
                        <td style={{ ...td, fontSize: 12, color: 'var(--muted)' }}>
                          {new Date(lead.deletedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          {lead.deletedBy ? ` · ${lead.deletedBy}` : ''}
                        </td>
                        <td style={td}>
                          <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: lead.daysRemaining <= 3 ? 'var(--danger)' : 'var(--warning)' }}>
                            {lead.daysRemaining}d left
                          </span>
                        </td>
                        <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" onClick={() => restoreFromTrash(lead)} className="tec-btn-secondary" style={{ padding: '4px 10px', fontSize: 12, color: 'var(--tec-teal)', borderColor: '#B7D4D1' }}>
                              <RotateCcw size={12} /> Restore
                            </button>
                            {isAdmin && (
                              <button type="button" onClick={() => deleteForever(lead)} className="tec-btn-secondary" style={{ padding: '4px 10px', fontSize: 12, color: 'var(--danger)', borderColor: '#FECACA' }}>
                                Delete forever
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 24px' }}>
        <div className="tec-card" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#FAFBF9', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ ...th, width: 32, padding: '10px 0 10px 12px' }}></th>
                  <th style={{ ...th, width: 34, padding: '10px 8px' }}>
                    <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={toggleAll} style={{ cursor: 'pointer' }} />
                  </th>
                  {[
                    ['company', 'Company'],
                    ['category', 'Business Line'],
                    ['stage', 'Stage'],
                    ['owner', 'Owner'],
                    ['updatedAt', 'Updated'],
                    ['nextActionDue', 'Due'],
                    ['dealValue', 'Deal Value'],
                  ].map(([col, label]) => (
                    <th key={col} onClick={() => toggleSort(col)} style={{ ...th, textAlign: col === 'dealValue' ? 'right' : 'left' }}>
                      {label}{sortIcon(col)}
                    </th>
                  ))}
                  <th style={th}>Contact</th>
                  <th style={th}>Next Action</th>
                  <th style={{ ...th, width: 40 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(lead => {
                  const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
                  const d = daysSince(lead.updatedAt)
                  const stuck = (() => {
                    if (lead.stage === 'Customer' || lead.stage === 'Closed Lost') return false
                    const last = lead.stageHistory?.[lead.stageHistory.length - 1]
                    if (!last) return false
                    return Math.floor((Date.now() - new Date(last.movedAt)) / 86400000) >= 14
                  })()
                  const isSelected = selected.has(lead.id)
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => openLead(lead.id)}
                      style={{
                        borderBottom: '1px solid var(--border)',
                        cursor: 'pointer',
                        transition: 'background 0.1s',
                        background: isSelected ? 'var(--teal-tint)' : lead.pinned ? '#FCFBF7' : 'transparent'
                      }}
                      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#FAFBF9' }}
                      onMouseLeave={e => { e.currentTarget.style.background = isSelected ? 'var(--teal-tint)' : lead.pinned ? '#FCFBF7' : 'transparent' }}
                    >
                      <td style={{ ...td, padding: '11px 0 11px 12px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={e => togglePin(e, lead)}
                          style={{ background: 'none', border: 'none', color: lead.pinned ? 'var(--warning)' : '#C5CFD2', padding: 2, display: 'inline-flex' }}
                          title={lead.pinned ? 'Unpin from priority' : 'Mark as priority'}
                        >
                          <Star size={14} fill={lead.pinned ? 'var(--warning)' : 'none'} />
                        </button>
                      </td>
                      <td style={{ ...td, padding: '11px 8px' }} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${lead.company}`} checked={isSelected} onChange={() => toggleOne(lead.id)} style={{ cursor: 'pointer' }} />
                      </td>
                      <td style={td}>
                        <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{lead.company}</div>
                        {(lead.product || lead.tecProduct) && (
                          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            {[lead.product, lead.tecProduct].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td style={td}>
                        {lead.category ? (
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--tec-teal)', background: 'var(--teal-tint)', padding: '2px 7px', borderRadius: 4 }}>
                            {lead.category}
                          </span>
                        ) : '—'}
                      </td>
                      <td style={td}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span style={stageChip(lead.stage)}>{lead.stage}</span>
                          {stuck && <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--danger)' }}>Stuck</span>}
                        </div>
                      </td>
                      <td style={{ ...td, color: 'var(--mid)' }}>{lead.owner}</td>
                      <td style={td}>
                        <span className="tabular-nums" style={{ color: d > 7 ? 'var(--danger)' : 'var(--muted)', fontSize: 12 }}>{d}d ago</span>
                      </td>
                      <td style={td}>
                        {fmtDue(lead.nextActionDue)
                          ? <span className="tabular-nums" style={{ fontSize: 12, fontWeight: isDueSoon(lead.nextActionDue) ? 600 : 500, color: dueColor(lead.nextActionDue), display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              {isDueSoon(lead.nextActionDue) && <Clock size={12} />}
                              {fmtDue(lead.nextActionDue)}
                            </span>
                          : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                      </td>
                      <td style={{ ...td, textAlign: 'right' }}>
                        {fmtValue(lead.dealValue)
                          ? <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{fmtValue(lead.dealValue)}</span>
                          : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                      </td>
                      <td style={td}>
                        {primary ? (
                          <div>
                            <div style={{ fontWeight: 500, color: 'var(--ink)' }}>{primary.name}</div>
                            {primary.title && <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{primary.title}</div>}
                          </div>
                        ) : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                      </td>
                      <td style={td}>
                        {lead.nextAction
                          ? <span style={{ fontSize: 12, color: lead.nextActionDue && new Date(lead.nextActionDue) < new Date() ? 'var(--danger)' : 'var(--mid)' }}>
                              {lead.nextAction.slice(0, 42)}{lead.nextAction.length > 42 ? '…' : ''}
                            </span>
                          : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>
                        }
                      </td>
                      <td style={{ ...td, textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={e => deleteLead(e, lead.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--muted)', padding: 4, display: 'inline-flex' }}
                          title="Delete lead"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--muted)', fontSize: 13.5 }}>
                No leads match your current filters.
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div style={{
          position: 'sticky', bottom: 0, background: 'var(--deep-teal)', color: '#fff',
          padding: '11px 24px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
          borderTop: '1px solid rgba(255,255,255,0.12)', zIndex: 10
        }}>
          <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 700, color: '#8ED0D6', minWidth: 80 }}>
            {selected.size} selected
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>Move to stage:</span>
            <select value={bulkStage} onChange={e => setBulkStage(e.target.value)} style={selDark}>
              <option value="">Pick stage...</option>
              {settings?.stages.map(s => <option key={s} style={{ color: 'var(--ink)' }}>{s}</option>)}
            </select>
            <button type="button" onClick={() => bulkAction('stage')} disabled={!bulkStage || bulkWorking} style={bulkBtn}>Apply</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>Reassign to:</span>
            <select value={bulkOwner} onChange={e => setBulkOwner(e.target.value)} style={selDark}>
              <option value="">Pick owner...</option>
              {settings?.owners.map(o => <option key={o} style={{ color: 'var(--ink)' }}>{o}</option>)}
            </select>
            <button type="button" onClick={() => bulkAction('owner')} disabled={!bulkOwner || bulkWorking} style={bulkBtn}>Apply</button>
          </div>

          <div style={{ flex: 1 }} />

          <button type="button" onClick={() => bulkAction('delete')} disabled={bulkWorking} style={{ ...bulkBtn, background: 'var(--danger)', borderColor: 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Trash2 size={13} /> Delete {selected.size}
          </button>
          <button type="button" onClick={() => setSelected(new Set())} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.65)', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5 }}>
            <X size={13} /> Clear
          </button>
        </div>
      )}

      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} />}
    </div>
  )
}

const inp = { padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const btnPrimary = { padding: '7px 16px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const th = { padding: '10px 14px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' }
const td = { padding: '12px 14px', verticalAlign: 'top' }
const selDark = { padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', fontSize: 12, color: '#fff', background: 'rgba(255,255,255,0.1)', cursor: 'pointer' }
const bulkBtn = { padding: '5px 12px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', background: 'rgba(255,255,255,0.15)', color: '#fff' }
