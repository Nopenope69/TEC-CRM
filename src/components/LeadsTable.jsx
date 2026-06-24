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

function fmtValue(v) {
  if (!v || isNaN(v)) return null
  const n = Number(v)
  if (n >= 10000000) return `₹${(n/10000000).toFixed(1)}Cr`
  if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

function daysSince(dateStr) {
  if (!dateStr) return null
  return Math.floor((Date.now() - new Date(dateStr)) / (1000 * 60 * 60 * 24))
}

export default function LeadsTable() {
  const { leads, settings, openLead, refresh } = useContext(AppContext)
  const [search, setSearch] = useState('')
  const [filterStage, setFilterStage] = useState('All')
  const [filterOwner, setFilterOwner] = useState('All')
  const [filterCat, setFilterCat] = useState('All')
  const [sortBy, setSortBy] = useState('updatedAt')
  const [sortDir, setSortDir] = useState('desc')
  const [showAdd, setShowAdd] = useState(false)

  const filtered = leads
    .filter(l => {
      if (search && !l.company.toLowerCase().includes(search.toLowerCase()) &&
          !l.product?.toLowerCase().includes(search.toLowerCase())) return false
      if (filterStage !== 'All' && l.stage !== filterStage) return false
      if (filterOwner !== 'All' && l.owner !== filterOwner) return false
      if (filterCat !== 'All' && l.category !== filterCat) return false
      return true
    })
    .sort((a, b) => {
      let av = a[sortBy], bv = b[sortBy]
      if (sortBy === 'company') { av = av?.toLowerCase(); bv = bv?.toLowerCase() }
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ? 1 : -1
      return 0
    })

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Toolbar */}
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', background: 'var(--white)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--deep)', marginRight: 4 }}>All Leads</h2>
        <input
          placeholder="Search company or product..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ ...inp, width: 220 }}
        />
        <select value={filterStage} onChange={e => setFilterStage(e.target.value)} style={inp}>
          <option>All</option>
          {settings?.stages.map(s => <option key={s}>{s}</option>)}
        </select>
        <select value={filterOwner} onChange={e => setFilterOwner(e.target.value)} style={inp}>
          <option>All</option>
          {settings?.owners.map(o => <option key={o}>{o}</option>)}
        </select>
        <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={inp}>
          <option>All</option>
          {settings?.categories.map(c => <option key={c}>{c}</option>)}
        </select>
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
              {[
                ['company', 'Company'],
                ['category', 'Category'],
                ['stage', 'Stage'],
                ['owner', 'Owner'],
                ['updatedAt', 'Last Updated'],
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
              return (
                <tr key={lead.id} onClick={() => openLead(lead.id)} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#F8FAFC'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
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
                    {fmtValue(lead.dealValue)
                      ? <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)' }}>{fmtValue(lead.dealValue)}</span>
                      : <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>}
                  </td>
                  <td style={td}>
                    <span style={{ color: d > 7 ? 'var(--red)' : 'var(--muted)', fontSize: 12 }}>{d}d ago</span>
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

      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} />}
    </div>
  )
}

const inp = { padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 13, color: 'var(--deep)', background: 'var(--white)' }
const btnPrimary = { padding: '7px 16px', background: 'var(--teal)', color: 'var(--white)', border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
const th = { padding: '10px 14px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' }
const td = { padding: '12px 14px', verticalAlign: 'top' }
