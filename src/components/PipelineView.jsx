import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'
import AddLeadModal from './AddLeadModal.jsx'
import ExportButton from './ExportButton.jsx'

const STAGE_COLORS = {
  'Prospected':   { bg: '#F3F4F6', border: '#D1D5DB', dot: '#9CA3AF' },
  'Outreached':   { bg: '#DBEAFE', border: '#BFDBFE', dot: '#3B82F6' },
  'Connected':    { bg: '#EDE9FE', border: '#DDD6FE', dot: '#8B5CF6' },
  'Meeting Done': { bg: '#CCFBF1', border: '#99F6E4', dot: '#0D9488' },
  'Site Audit':   { bg: '#FEF3C7', border: '#FDE68A', dot: '#D97706' },
  'Proposal Sent':{ bg: '#FFEDD5', border: '#FED7AA', dot: '#EA580C' },
  'Negotiation':  { bg: '#FEE2E2', border: '#FECACA', dot: '#DC2626' },
  'Pilot':        { bg: '#DCFCE7', border: '#BBF7D0', dot: '#16A34A' },
  'Customer':     { bg: '#F0FDF4', border: '#86EFAC', dot: '#166534' },
}

function daysSinceStage(lead) {
  const last = lead.stageHistory?.[lead.stageHistory.length - 1]
  if (!last) return 0
  return Math.floor((Date.now() - new Date(last.movedAt)) / (1000 * 60 * 60 * 24))
}

function isNew(lead) {
  return (Date.now() - new Date(lead.createdAt)) < 7 * 24 * 60 * 60 * 1000
}

export default function PipelineView() {
  const { leads, settings, owner, refresh, openLead } = useContext(AppContext)
  const [filterOwner, setFilterOwner] = useState('All')
  const [filterCat, setFilterCat] = useState('All')
  const [showAdd, setShowAdd] = useState(false)
  const [dragging, setDragging] = useState(null)
  const [dragOver, setDragOver] = useState(null)

  const filtered = leads.filter(l => {
    if (filterOwner !== 'All' && l.owner !== filterOwner) return false
    if (filterCat !== 'All' && l.category !== filterCat) return false
    return true
  })

  const stages = settings?.stages || []

  async function moveStage(leadId, newStage) {
    await fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: newStage, movedBy: owner, stageNote: `Moved via pipeline board` })
    })
    refresh()
  }

  function handleDrop(e, stage) {
    e.preventDefault()
    if (dragging && dragging !== stage) {
      moveStage(dragging, stage)
    }
    setDragging(null)
    setDragOver(null)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Toolbar */}
      <div style={{
        padding: '16px 24px', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', gap: 12, background: 'var(--white)'
      }}>
        <div style={{ flex: 1, display: 'flex', align: 'center', gap: 12 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--deep)', marginRight: 8 }}>Pipeline</h2>
          <select value={filterOwner} onChange={e => setFilterOwner(e.target.value)} style={inputStyle}>
            <option>All</option>
            {settings?.owners.map(o => <option key={o}>{o}</option>)}
          </select>
          <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={inputStyle}>
            <option>All</option>
            {settings?.categories.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <ExportButton />
        <button onClick={() => setShowAdd(true)} style={btnPrimary}>+ Add Lead</button>
      </div>

      {/* Kanban board */}
      <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 12, height: '100%', minWidth: 'max-content' }}>
          {stages.map(stage => {
            const stageLeads = filtered.filter(l => l.stage === stage)
            const col = STAGE_COLORS[stage] || { bg: '#F3F4F6', border: '#D1D5DB', dot: '#9CA3AF' }
            return (
              <div
                key={stage}
                style={{
                  width: 220, flexShrink: 0, display: 'flex', flexDirection: 'column',
                  background: dragOver === stage ? '#F0FDF4' : '#F8FAFC',
                  border: dragOver === stage ? '2px dashed var(--teal)' : '1px solid var(--border)',
                  borderRadius: 10, transition: 'all 0.15s'
                }}
                onDragOver={e => { e.preventDefault(); setDragOver(stage) }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => handleDrop(e, stage)}
              >
                {/* Column header */}
                <div style={{
                  padding: '12px 14px 10px', borderBottom: '1px solid var(--border)',
                  display: 'flex', alignItems: 'center', gap: 6
                }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.dot, display: 'inline-block' }} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--mid)', flex: 1 }}>{stage}</span>
                  <span style={{
                    fontSize: 11, fontWeight: 700, color: col.dot,
                    background: col.bg, border: `1px solid ${col.border}`,
                    borderRadius: 10, padding: '1px 7px'
                  }}>{stageLeads.length}</span>
                </div>

                {/* Cards */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px' }}>
                  {stageLeads.map(lead => {
                    const d = daysSinceStage(lead)
                    const stuck = d >= 14
                    const newLead = isNew(lead)
                    const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
                    return (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={() => setDragging(lead.id)}
                        onDragEnd={() => { setDragging(null); setDragOver(null) }}
                        onClick={() => openLead(lead.id)}
                        style={{
                          background: 'var(--white)', border: '1px solid var(--border)',
                          borderRadius: 8, padding: '10px 12px', marginBottom: 8,
                          cursor: 'grab', transition: 'box-shadow 0.12s',
                          opacity: dragging === lead.id ? 0.4 : 1,
                          borderLeft: lead.priority === 'high' ? '3px solid var(--amber)' : '1px solid var(--border)'
                        }}
                        onMouseEnter={e => e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)'}
                        onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}
                      >
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--deep)', marginBottom: 4 }}>
                          {lead.company}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
                          {lead.category} {lead.product ? `· ${lead.product}` : ''}
                        </div>
                        {primary && (
                          <div style={{ fontSize: 11, color: 'var(--mid)', marginBottom: 6 }}>
                            👤 {primary.name}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 10, color: 'var(--muted)' }}>{lead.owner}</span>
                          {stuck && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--red)', background: 'var(--red-light)', padding: '1px 5px', borderRadius: 4 }}>STUCK {d}d</span>}
                          {newLead && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--purple)', background: 'var(--purple-light)', padding: '1px 5px', borderRadius: 4 }}>NEW</span>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} />}
    </div>
  )
}

const inputStyle = {
  padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)',
  fontSize: 13, color: 'var(--deep)', background: 'var(--white)', cursor: 'pointer'
}

const btnPrimary = {
  padding: '7px 16px', background: 'var(--teal)', color: 'var(--white)',
  border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600,
  cursor: 'pointer', transition: 'background 0.15s'
}
