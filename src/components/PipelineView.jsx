import { useContext, useState } from 'react'
import { Plus, MessageSquarePlus, User } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import AddLeadModal from './AddLeadModal.jsx'
import ExportButton from './ExportButton.jsx'
import QuickLogPanel from './QuickLogPanel.jsx'
import LossReasonModal from './LossReasonModal.jsx'
import ProposalPromptModal from './ProposalPromptModal.jsx'

const STAGE_PROB = {
  'Prospected': 5, 'Outreached': 10, 'Connected': 20, 'Meeting Done': 30,
  'Site Audit': 40, 'Proposal Sent': 50, 'Negotiation': 70, 'Pilot': 85, 'Customer': 100
}

function fmtValue(v) {
  if (!v || isNaN(v) || v === 0) return null
  const n = Number(v)
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)} Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`
  return `₹${n.toLocaleString('en-IN')}`
}

const STAGE_DOT = {
  'Prospected': '#637276',
  'Outreached': '#2F6F8F',
  'Connected': '#645B8F',
  'Meeting Done': '#347F88',
  'Site Audit': '#A96C1E',
  'Proposal Sent': '#A96C1E',
  'Negotiation': '#A84638',
  'Pilot': '#386F59',
  'Customer': '#386F59',
  'Closed Lost': '#A84638',
}

function daysSinceStage(lead) {
  const last = lead.stageHistory?.[lead.stageHistory.length - 1]
  if (!last) return 0
  return Math.floor((Date.now() - new Date(last.movedAt)) / 86400000)
}

function isNew(lead) {
  return (Date.now() - new Date(lead.createdAt)) < 7 * 86400000
}

export default function PipelineView() {
  const { leads, upsertLead, settings, owner, openLead, showToast } = useContext(AppContext)
  const [filterOwner, setFilterOwner] = useState('All')
  const [filterCat, setFilterCat] = useState('All')
  const [filterProd, setFilterProd] = useState('All')
  const [filterTecProd, setFilterTecProd] = useState('All')
  const [showLost, setShowLost] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [dragging, setDragging] = useState(null)
  const [dragOver, setDragOver] = useState(null)
  const [quickLogLead, setQuickLogLead] = useState(null)
  const [lossLead, setLossLead] = useState(null)
  const [proposalPrompt, setProposalPrompt] = useState(null) // { lead, stage }

  const filtered = leads.filter(l => {
    if (filterOwner !== 'All' && l.owner !== filterOwner) return false
    if (filterCat !== 'All' && l.category !== filterCat) return false
    if (filterProd !== 'All' && l.product !== filterProd) return false
    if (filterTecProd !== 'All' && l.tecProduct !== filterTecProd) return false
    return true
  })

  const productOptions = [...new Set(
    leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.product).filter(Boolean)
  )].sort()

  const tecProductOptions = [...new Set([
    ...(filterCat === 'All'
      ? Object.values(settings?.productsByCategory || {}).flat()
      : (settings?.productsByCategory?.[filterCat] || [])),
    ...leads.filter(l => filterCat === 'All' || l.category === filterCat).map(l => l.tecProduct).filter(Boolean)
  ])].sort()

  const baseStages = settings?.stages || []
  const stages = showLost && !baseStages.includes('Closed Lost')
    ? [...baseStages, 'Closed Lost']
    : baseStages
  const lostCount = filtered.filter(l => l.stage === 'Closed Lost').length

  async function moveStage(lead, newStage, extra = {}) {
    const prevLead = lead
    const prevStage = lead.stage
    // Optimistically move the card immediately
    upsertLead({ ...lead, stage: newStage, ...extra })
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: lead.version,
          stage: newStage,
          movedBy: owner,
          stageNote: 'Moved via pipeline board',
          ...extra,
        })
      })
      upsertLead(updated)
      if (showToast) {
        showToast(`Moved ${lead.company} → ${newStage}`, async () => {
          const reverted = await apiFetch(`/api/leads/${lead.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: updated.version, stage: prevStage, movedBy: owner, stageNote: 'Undo pipeline move' })
          })
          upsertLead(reverted)
        })
      }
    } catch (err) {
      if (err.status === 409 && err.data?.current) upsertLead(err.data.current)
      else upsertLead(prevLead)
      if (showToast) showToast(err.message)
    }
  }

  function needsProposalCommercials(lead, stage) {
    return (stage === 'Proposal Sent' || stage === 'Negotiation') && (!lead.dealValue || !lead.expectedCloseDate)
  }

  function handleStageSelect(lead, nextStage) {
    if (!nextStage || nextStage === lead.stage) return
    if (nextStage === 'Closed Lost') {
      setLossLead(lead)
    } else if (needsProposalCommercials(lead, nextStage)) {
      setProposalPrompt({ lead, stage: nextStage })
    } else {
      moveStage(lead, nextStage)
    }
  }

  function handleDrop(e, stage) {
    e.preventDefault()
    const lead = leads.find(l => l.id === dragging)
    if (lead && lead.stage !== stage) {
      if (stage === 'Closed Lost') setLossLead(lead)
      else if (needsProposalCommercials(lead, stage)) setProposalPrompt({ lead, stage })
      else moveStage(lead, stage)
    }
    setDragging(null)
    setDragOver(null)
  }

  const openDealsWithValue = filtered.filter(l => l.dealValue && !isNaN(l.dealValue) && l.stage !== 'Customer' && l.stage !== 'Closed Lost')
  const totalPipeline = openDealsWithValue.reduce((sum, l) => sum + Number(l.dealValue), 0)
  const weightedPipeline = openDealsWithValue.reduce((sum, l) => sum + Number(l.dealValue) * (STAGE_PROB[l.stage] || 0) / 100, 0)
  const wonValue = filtered.filter(l => l.stage === 'Customer' && l.dealValue).reduce((sum, l) => sum + Number(l.dealValue), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--canvas)' }}>
      {/* Header + Toolbar */}
      <div style={{ padding: '18px 24px 14px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              COMMERCIAL / PIPELINE
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.02em' }}>Pipeline</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {dragging && (
              <div
                onDragOver={e => { e.preventDefault(); setDragOver('Closed Lost') }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => handleDrop(e, 'Closed Lost')}
                style={{
                  padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                  border: dragOver === 'Closed Lost' ? '2px dashed var(--danger)' : '1px dashed var(--danger)',
                  background: 'var(--danger-light)', color: 'var(--danger)'
                }}
              >
                Drop to Mark Closed Lost
              </div>
            )}
            <ExportButton />
            <button type="button" onClick={() => setShowAdd(true)} className="tec-btn-primary">
              <Plus size={15} strokeWidth={2.2} />
              New lead
            </button>
          </div>
        </div>

        {/* Filters + Compact Summary */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
              onClick={() => setShowLost(s => !s)}
              className="tec-btn-secondary"
              style={{
                borderColor: showLost ? 'var(--danger)' : 'var(--border)',
                background: showLost ? 'var(--danger-light)' : 'var(--surface)',
                color: showLost ? 'var(--danger)' : 'var(--muted)'
              }}
            >
              {showLost ? 'Hide Lost' : `Lost (${lostCount})`}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 12.5 }}>
            <div>
              <span style={{ color: 'var(--muted)', marginRight: 6 }}>Open:</span>
              <strong className="tabular-nums" style={{ color: 'var(--ink)' }}>{fmtValue(totalPipeline) || '—'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--muted)', marginRight: 6 }}>Weighted:</span>
              <strong className="tabular-nums" style={{ color: 'var(--tec-teal)' }}>{fmtValue(weightedPipeline) || '—'}</strong>
            </div>
            {wonValue > 0 && (
              <div>
                <span style={{ color: 'var(--muted)', marginRight: 6 }}>Won:</span>
                <strong className="tabular-nums" style={{ color: 'var(--success)' }}>{fmtValue(wonValue)}</strong>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Kanban Board */}
      <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 12, height: '100%', minWidth: 'max-content' }}>
          {stages.map(stage => {
            const stageLeads = filtered.filter(l => l.stage === stage)
            const dotColor = STAGE_DOT[stage] || '#637276'
            const stageTotal = stageLeads.filter(l => l.dealValue).reduce((s, l) => s + Number(l.dealValue), 0)
            return (
              <div
                key={stage}
                style={{
                  width: 244, flexShrink: 0, display: 'flex', flexDirection: 'column',
                  background: dragOver === stage ? 'var(--teal-tint)' : '#EFECE6',
                  backgroundColor: dragOver === stage ? 'var(--teal-tint)' : '#F0F2EE',
                  border: dragOver === stage ? '1.5px dashed var(--tec-teal)' : '1px solid var(--border)',
                  borderRadius: 8, transition: 'background 0.15s'
                }}
                onDragOver={e => { e.preventDefault(); setDragOver(stage) }}
                onDragLeave={() => setDragOver(null)}
                onDrop={e => handleDrop(e, stage)}
              >
                {/* Column Header */}
                <div style={{
                  padding: '10px 12px', borderBottom: '1px solid var(--border)',
                  background: 'var(--surface)', borderRadius: '8px 8px 0 0',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {stage}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {stageTotal > 0 && (
                      <span className="tabular-nums" style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>
                        {fmtValue(stageTotal)}
                      </span>
                    )}
                    <span className="tabular-nums" style={{
                      fontSize: 11, fontWeight: 700, color: 'var(--ink)',
                      background: 'var(--canvas)', border: '1px solid var(--border)',
                      borderRadius: 4, padding: '1px 6px'
                    }}>
                      {stageLeads.length}
                    </span>
                  </div>
                </div>

                {/* Cards */}
                <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {stageLeads.map(lead => {
                    const d = daysSinceStage(lead)
                    const isClosed = lead.stage === 'Customer' || lead.stage === 'Closed Lost'
                    const stuck = !isClosed && d >= 14
                    const noNext = !isClosed && !lead.nextAction?.trim()
                    const newLead = isNew(lead)
                    const val = fmtValue(lead.dealValue)
                    return (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={() => setDragging(lead.id)}
                        onDragEnd={() => { setDragging(null); setDragOver(null) }}
                        onClick={() => openLead(lead.id)}
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderLeft: lead.priority === 'high' ? '3px solid var(--warning)' : '1px solid var(--border)',
                          borderRadius: 6,
                          padding: '10px 11px',
                          cursor: 'pointer',
                          opacity: dragging === lead.id ? 0.45 : 1,
                          transition: 'border-color 0.15s'
                        }}
                        onMouseEnter={e => e.currentTarget.style.borderColor = '#B9C7C3'}
                        onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6, marginBottom: 4 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.3 }}>
                            {lead.company}
                          </div>
                          {val && (
                            <span className="tabular-nums" style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--tec-teal)', whiteSpace: 'nowrap' }}>
                              {val}
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>
                          {[lead.category, lead.product, lead.tecProduct].filter(Boolean).join(' · ')}
                        </div>

                        {lead.nextAction && (
                          <div style={{ fontSize: 11.5, color: 'var(--mid)', marginBottom: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            Next: {lead.nextAction}
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                          {lead.stage === 'Closed Lost' && lead.lossReason && (
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-light)', padding: '1px 6px', borderRadius: 4 }}>
                              {lead.lossReason}
                            </span>
                          )}
                          {stuck && (
                            <span className="tabular-nums" style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-light)', padding: '1px 6px', borderRadius: 4 }}>
                              Stuck {d}d
                            </span>
                          )}
                          {noNext && !stuck && (
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--warning)', background: 'var(--warning-light)', padding: '1px 6px', borderRadius: 4 }}>
                              No next step
                            </span>
                          )}
                          {newLead && (
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--tec-teal)', background: 'var(--teal-tint)', padding: '1px 6px', borderRadius: 4 }}>
                              New
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingTop: 6, borderTop: '1px solid #EEF2F0' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <User size={11} /> {lead.owner} · <span className="tabular-nums">{d}d</span>
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={e => e.stopPropagation()}>
                            <select
                              aria-label={`Move ${lead.company} to stage`}
                              value={lead.stage}
                              onChange={e => handleStageSelect(lead, e.target.value)}
                              style={{
                                fontSize: 11, padding: '2px 4px', borderRadius: 4,
                                border: '1px solid var(--border)', background: 'var(--canvas)', color: 'var(--mid)',
                                maxWidth: 84
                              }}
                            >
                              {baseStages.map(s => <option key={s} value={s}>{s}</option>)}
                              <option value="Closed Lost">Closed Lost</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => setQuickLogLead(lead)}
                              title="Quick log activity"
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 3,
                                background: 'var(--teal-tint)', border: '1px solid #C2DAD7', borderRadius: 4,
                                fontSize: 11, padding: '2px 6px', color: 'var(--tec-teal)', fontWeight: 600
                              }}
                            >
                              <MessageSquarePlus size={11} /> Log
                            </button>
                          </div>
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
          onLogged={(updated) => { if (updated) upsertLead(updated) }}
        />
      )}
      {lossLead && (
        <LossReasonModal
          lead={lossLead}
          reasons={settings?.lossReasons}
          onCancel={() => setLossLead(null)}
          onConfirm={async (lossReason, lossNote) => {
            await moveStage(lossLead, 'Closed Lost', { lossReason, lossNote })
            setLossLead(null)
          }}
        />
      )}
      {proposalPrompt && (
        <ProposalPromptModal
          lead={proposalPrompt.lead}
          targetStage={proposalPrompt.stage}
          onCancel={() => setProposalPrompt(null)}
          onSkip={async () => {
            const { lead, stage } = proposalPrompt
            setProposalPrompt(null)
            await moveStage(lead, stage)
          }}
          onConfirm={async (patch) => {
            const { lead, stage } = proposalPrompt
            setProposalPrompt(null)
            await moveStage(lead, stage, patch)
          }}
        />
      )}
    </div>
  )
}
