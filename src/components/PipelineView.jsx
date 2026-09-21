import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'
import AddLeadModal from './AddLeadModal.jsx'
import ExportButton from './ExportButton.jsx'
import QuickLogPanel from './QuickLogPanel.jsx'

const STAGE_PROB = {
  'Prospected': 5, 'Outreached': 10, 'Connected': 20, 'Meeting Done': 30,
  'Site Audit': 40, 'Proposal Sent': 50, 'Negotiation': 70, 'Pilot': 85, 'Customer': 100
}

function fmtValue(v) {
  if (!v || isNaN(v) || v === 0) return null
  const n = Number(v)
  if (n >= 10000000) return `₹${(n/10000000).toFixed(1)}Cr`
  if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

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
  const [filterProd, setFilterProd] = useState('All')
  const [showAdd, setShowAdd] = useState(false)
  const [dragging, setDragging] = useState(null)
  const [dragOver, setDragOver] = useState(null)
  const [quickLogLead, setQuickLogLead] = useState(null)

  const filtered = leads.filter(l => {
    if (filterOwner !== 'All' && l.owner !== filterOwner) return false
    if (filterCat !== 'All' && l.category !== filterCat) return false
    if (filterProd !== 'All' && l.product !== filterProd) return false
    return true
  })

  // Product options follow the selected Category and come straight from the data
  const productOptions = [...new Set(
    leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.product).filter(Boolean)
  )].sort()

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
          <select value={filterCat} onChange={e => { setFilterCat(e.target.value); setFilterProd('All') }} style={inputStyle}>
            <option>All</option>
            {settings?.categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <select value={filterProd} onChange={e => setFilterProd(e.target.value)} style={{ ...inputStyle, maxWidth: 200 }} title="Filter by product">
            <option value="All">All products</option>
            {productOptions.map(p => <option key={p}>{p}</option>)}
          </select>
        </div>
        <ExportButton />
        <button onClick={() => setShowAdd(true)} style={btnPrimary}>+ Add Lead</button>
      </div>

      {/* Pipeline value summary */}
      {(() => {
        const leadsWithValue = filtered.filter(l => l.dealValue && !isNaN(l.dealValue) && l.stage !== 'Customer')
        if (leadsWithValue.length === 0) return null
        const totalPipeline = leadsWithValue.reduce((sum, l) => sum + Number(l.dealValue), 0)
        const weightedPipeline = leadsWithValue.reduce((sum, l) => sum + Number(l.dealValue) * (STAGE_PROB[l.stage] || 0) / 100, 0)
        const wonValue = filtered.filter(l => l.stage === 'Customer' && l.dealValue).reduce((sum, l) => sum + Number(l.dealValue), 0)
        return (
          <div style={{ padding: '10px 24px', background: '#0a1628', display: 'flex', gap: 32, alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Total Pipeline</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{fmtValue(totalPipeline) || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Weighted (Expected)</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#0d9488' }}>{fmtValue(weightedPipeline) || '—'}</div>
            </div>
            {wonValue > 0 && (
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Won</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#4ade80' }}>{fmtValue(wonValue)}</div>
              </div>
            )}
            <div style={{ flex: 1 }} />
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>Weighted = value × stage probability</div>
          </div>
        )
      })()}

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
                {(() => {
                  const stageTotal = stageLeads.filter(l => l.dealValue).reduce((s, l) => s + Number(l.dealValue), 0)
                  return (
                    <div style={{
                      padding: '12px 14px 10px', borderBottom: '1px solid var(--border)',
                      display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'
                    }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.dot, display: 'inline-block', flexShrink: 0 }} />
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--mid)', flex: 1 }}>{stage}</span>
                      <span style={{
                        fontSize: 11, fontWeight: 700, color: col.dot,
                        background: col.bg, border: `1px solid ${col.border}`,
                        borderRadius: 10, padding: '1px 7px'
                      }}>{stageLeads.length}</span>
                      {stageTotal > 0 && (
                        <div style={{ width: '100%', fontSize: 10, fontWeight: 600, color: 'var(--muted)', paddingLeft: 14, marginTop: -4 }}>
                          {fmtValue(stageTotal)}
                        </div>
                      )}
                    </div>
                  )
                })()}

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
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span style={{ fontSize: 10, color: 'var(--muted)', flex: 1 }}>{lead.owner}</span>
                          {stuck && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--red)', background: 'var(--red-light)', padding: '1px 5px', borderRadius: 4 }}>STUCK {d}d</span>}
                          {newLead && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--purple)', background: 'var(--purple-light)', padding: '1px 5px', borderRadius: 4 }}>NEW</span>}
                          <button
                            onClick={e => { e.stopPropagation(); setQuickLogLead(lead) }}
                            title="Log activity"
                            style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11, padding: '1px 6px', cursor: 'pointer', color: 'var(--teal-dark)', fontWeight: 700, lineHeight: 1.4 }}
                          >+ Log</button>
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
      {quickLogLead && (
        <QuickLogPanel
          lead={quickLogLead}
          settings={settings}
          currentOwner={owner}
          onClose={() => setQuickLogLead(null)}
          onLogged={refresh}
        />
      )}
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
