import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'
import AddLeadModal from './AddLeadModal.jsx'
import ExportButton from './ExportButton.jsx'

const STAGE_CHIP = {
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

function stageChip(stage) {
  const [color, bg] = STAGE_CHIP[stage] || ['#6B7280', '#F3F4F6']
  return { fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20, background: bg, color, display: 'inline-block', whiteSpace: 'nowrap' }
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
  const { leads, settings, openLead, refresh } = useContext(AppContext)
  const [search, setSearch] = useState('')
  const [filterStage, setFilterStage] = useState('All')
  const [filterOwner, setFilterOwner] = useState('All')
  const [filterCat, setFilterCat] = useState('All')
  const [filterProd, setFilterProd] = useState('All')
  const [sortBy, setSortBy] = useState('updatedAt')
  const [sortDir, setSortDir] = useState('desc')
  const [showAdd, setShowAdd] = useState(false)
  const [priorityOnly, setPriorityOnly] = useState(false)

  async function togglePin(e, lead) {
    e.stopPropagation()
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: !lead.pinned })
    })
    refresh()
  }

  // Bulk selection
  const [selected, setSelected] = useState(new Set())
  const [bulkStage, setBulkStage] = useState('')
  const [bulkOwner, setBulkOwner] = useState('')
  const [bulkWorking, setBulkWorking] = useState(false)

  // Product options follow the selected Category and come straight from the data,
  // so a new product tag shows up here without any settings change.
  const productOptions = [...new Set(
    leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.product).filter(Boolean)
  )].sort()

  const filtered = leads
    .filter(l => {
      if (search) {
        const q = search.toLowerCase()
        const matchCompany = l.company?.toLowerCase().includes(q)
        const matchProduct = l.product?.toLowerCase().includes(q)
        const matchContact = l.contacts?.some(c => c.name?.toLowerCase().includes(q))
        const matchNotes = l.notes?.toLowerCase().includes(q)
        if (!matchCompany && !matchProduct && !matchContact && !matchNotes) return false
      }
      if (filterStage !== 'All' && l.stage !== filterStage) return false
      if (filterOwner !== 'All' && l.owner !== filterOwner) return false
      if (filterCat !== 'All' && l.category !== filterCat) return false
      if (filterProd !== 'All' && l.product !== filterProd) return false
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
    if (!window.confirm('Delete this lead?')) return
    await fetch(`/api/leads/${id}`, { method: 'DELETE' })
    refresh()
  }

  async function bulkAction(action) {
    if (selected.size === 0) return
    const ids = [...selected]

    if (action === 'delete') {
      if (!window.confirm(`Delete ${ids.length} leads? This cannot be undone.`)) return
      setBulkWorking(true)
      await Promise.all(ids.map(id => fetch(`/api/leads/${id}`, { method: 'DELETE' })))
      setSelected(new Set())
      setBulkWorking(false)
      refresh()
      return
    }

    if (action === 'stage' && bulkStage) {
      setBulkWorking(true)
      await Promise.all(ids.map(id => fetch(`/api/leads/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: bulkStage, movedBy: 'Bulk action', stageNote: 'Bulk stage move' })
      })))
      setSelected(new Set())
      setBulkStage('')
      setBulkWorking(false)
      refresh()
      return
    }

    if (action === 'owner' && bulkOwner) {
      setBulkWorking(true)
      await Promise.all(ids.map(id => fetch(`/api/leads/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner: bulkOwner })
      })))
      setSelected(new Set())
      setBulkOwner('')
      setBulkWorking(false)
      refresh()
      return
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Toolbar */}
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', background: 'var(--white)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--deep)', marginRight: 4 }}>All Leads</h2>
        <input
          placeholder="Search company, contact, notes..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ ...inp, width: 240 }}
        />
        <select value={filterStage} onChange={e => setFilterStage(e.target.value)} style={inp}>
          <option>All</option>
          {settings?.stages.map(s => <option key={s}>{s}</option>)}
        </select>
        <select value={filterOwner} onChange={e => setFilterOwner(e.target.value)} style={inp}>
          <option>All</option>
          {settings?.owners.map(o => <option key={o}>{o}</option>)}
        </select>
        <select value={filterCat} onChange={e => { setFilterCat(e.target.value); setFilterProd('All') }} style={inp}>
          <option>All</option>
          {settings?.categories.map(c => <option key={c}>{c}</option>)}
        </select>
        <select value={filterProd} onChange={e => setFilterProd(e.target.value)} style={{ ...inp, maxWidth: 200 }} title="Filter by product">
          <option value="All">All products</option>
          {productOptions.map(p => <option key={p}>{p}</option>)}
        </select>
        <button
          onClick={() => setPriorityOnly(v => !v)}
          style={{
            ...inp, cursor: 'pointer', fontWeight: 600,
            color: priorityOnly ? '#B45309' : 'var(--muted)',
            background: priorityOnly ? '#FFFBEB' : '#fff',
            borderColor: priorityOnly ? '#FDE68A' : undefined
          }}
          title="Show only priority (starred) leads"
        >★ Priority only</button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{filtered.length} leads</span>
        <ExportButton />
        <button onClick={() => setShowAdd(true)} style={btnPrimary}>+ Add Lead</button>
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: 'var(--surface)', borderBottom: '2px solid var(--border)', position: 'sticky', top: 0, zIndex: 1 }}>
              <th style={{ ...th, width: 30, padding: '10px 0 10px 12px' }}></th>
              <th style={{ ...th, width: 36, padding: '10px 8px 10px 8px' }}>
                <input type="checkbox" checked={allSelected} onChange={toggleAll} style={{ cursor: 'pointer' }} />
              </th>
              {[
                ['company', 'Company'],
                ['category', 'Category'],
                ['stage', 'Stage'],
                ['owner', 'Owner'],
                ['updatedAt', 'Last Updated'],
                ['nextActionDue', 'Due'],
                ['dealValue', 'Deal Value'],
              ].map(([col, label]) => (
                <th key={col} onClick={() => toggleSort(col)} style={th}>{label}{sortIcon(col)}</th>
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
                const last = lead.stageHistory?.[lead.stageHistory.length - 1]
                if (!last) return false
                return Math.floor((Date.now() - new Date(last.movedAt)) / (1000 * 60 * 60 * 24)) >= 14
              })()
              const isSelected = selected.has(lead.id)
              return (
                <tr
                  key={lead.id}
                  onClick={() => openLead(lead.id)}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', transition: 'background 0.1s', background: isSelected ? '#F0FDF4' : lead.pinned ? '#FFFDF5' : 'transparent' }}
                  onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#F8FAFC' }}
                  onMouseLeave={e => { e.currentTarget.style.background = isSelected ? '#F0FDF4' : lead.pinned ? '#FFFDF5' : 'transparent' }}
                >
                  <td style={{ ...td, padding: '12px 0 12px 12px', textAlign: 'center' }}>
                    <button
                      onClick={e => togglePin(e, lead)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, lineHeight: 1, color: lead.pinned ? '#F59E0B' : '#D1D5DB', padding: 0 }}
                      title={lead.pinned ? 'Unpin from priority' : 'Mark as priority'}
                    >{lead.pinned ? '★' : '☆'}</button>
                  </td>
                  <td style={{ ...td, padding: '12px 8px 12px 8px' }} onClick={e => { e.stopPropagation(); toggleOne(lead.id) }}>
                    <input type="checkbox" checked={isSelected} onChange={() => toggleOne(lead.id)} style={{ cursor: 'pointer' }} />
                  </td>
                  <td style={td}>
                    <div style={{ fontWeight: 600, color: 'var(--deep)' }}>{lead.company}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{lead.product}</div>
                  </td>
                  <td style={td}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--teal-dark)', background: 'var(--teal-light)', padding: '2px 7px', borderRadius: 20 }}>
                      {lead.category}
                    </span>
                  </td>
                  <td style={td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={stageChip(lead.stage)}>{lead.stage}</span>
                      {stuck && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--red)' }}>STUCK</span>}
                    </div>
                  </td>
                  <td style={td}>{lead.owner}</td>
                  <td style={td}>
                    <span style={{ color: d > 7 ? 'var(--red)' : 'var(--muted)', fontSize: 12 }}>{d}d ago</span>
                  </td>
                  <td style={td}>
                    {fmtDue(lead.nextActionDue)
                      ? <span style={{ fontSize: 12, fontWeight: isDueSoon(lead.nextActionDue) ? 700 : 500, color: dueColor(lead.nextActionDue) }}>
                          {isDueSoon(lead.nextActionDue) ? '⏰ ' : ''}{fmtDue(lead.nextActionDue)}
                        </span>
                      : <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={td}>
                    {fmtValue(lead.dealValue)
                      ? <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)' }}>{fmtValue(lead.dealValue)}</span>
                      : <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={td}>
                    {primary ? (
                      <div>
                        <div style={{ fontWeight: 500 }}>{primary.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{primary.title}</div>
                      </div>
                    ) : <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={td}>
                    {lead.nextAction
                      ? <span style={{ fontSize: 12, color: lead.nextActionDue && new Date(lead.nextActionDue) < new Date() ? 'var(--red)' : 'var(--mid)' }}>
                          {lead.nextAction.slice(0, 40)}{lead.nextAction.length > 40 ? '...' : ''}
                        </span>
                      : <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>
                    }
                  </td>
                  <td style={{ ...td, textAlign: 'center' }}>
                    <button onClick={e => deleteLead(e, lead.id)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 16, padding: '0 4px' }} title="Delete">×</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--muted)', fontSize: 14 }}>
            No leads match your filters.
          </div>
        )}
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div style={{
          position: 'sticky', bottom: 0, background: 'var(--deep)', color: '#fff',
          padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 12,
          boxShadow: '0 -4px 16px rgba(0,0,0,0.15)', zIndex: 10
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#0d9488', minWidth: 80 }}>
            {selected.size} selected
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>Move to stage:</span>
            <select value={bulkStage} onChange={e => setBulkStage(e.target.value)} style={{ ...selDark }}>
              <option value="">Pick stage...</option>
              {settings?.stages.map(s => <option key={s}>{s}</option>)}
            </select>
            <button onClick={() => bulkAction('stage')} disabled={!bulkStage || bulkWorking} style={bulkBtn}>Apply</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>Reassign to:</span>
            <select value={bulkOwner} onChange={e => setBulkOwner(e.target.value)} style={selDark}>
              <option value="">Pick owner...</option>
              {settings?.owners.map(o => <option key={o}>{o}</option>)}
            </select>
            <button onClick={() => bulkAction('owner')} disabled={!bulkOwner || bulkWorking} style={bulkBtn}>Apply</button>
          </div>

          <div style={{ flex: 1 }} />

          <button onClick={() => bulkAction('delete')} disabled={bulkWorking} style={{ ...bulkBtn, background: '#DC2626', borderColor: '#DC2626' }}>
            🗑 Delete {selected.size}
          </button>
          <button onClick={() => setSelected(new Set())} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: 13 }}>
            Clear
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
