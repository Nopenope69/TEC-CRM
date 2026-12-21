import { useContext, useMemo, useState } from 'react'
import { Plus, Check, Clock, MessageSquarePlus, ArrowRight, AlertCircle } from 'lucide-react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import QuickLogPanel from './QuickLogPanel.jsx'
import AddLeadModal from './AddLeadModal.jsx'

function daysSince(dateStr) {
  if (!dateStr) return 999
  return Math.floor((Date.now() - new Date(dateStr)) / 86400000)
}

function lastActivityDate(lead) {
  if (!lead.activities || lead.activities.length === 0) return null
  const sorted = [...lead.activities].sort((a, b) => new Date(b.date) - new Date(a.date))
  return sorted[0].date
}

function lastActivityType(lead) {
  if (!lead.activities || lead.activities.length === 0) return null
  const sorted = [...lead.activities].sort((a, b) => new Date(b.date) - new Date(a.date))
  return sorted[0].type
}

function fmtValue(v) {
  if (!v || isNaN(v) || v === 0) return '₹0'
  const n = Number(v)
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)} Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`
  return `₹${n.toLocaleString('en-IN')}`
}

function timeAgo(d) {
  if (!d) return ''
  const s = Math.floor((Date.now() - new Date(d)) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const days = Math.floor(h / 24); if (days < 7) return `${days}d ago`
  return `${Math.floor(days / 7)}w ago`
}

const CAT_BADGE = {
  ESS: { bg: '#EAF2F6', color: '#245873' },
  Mobility: { bg: '#E8F2F1', color: '#2B6B73' },
  MHE: { bg: '#FDF6EC', color: '#8A5616' },
  VPP: { bg: '#F1EFF8', color: '#544B7C' },
}

export default function TodayView() {
  const { leads, upsertLead, settings, owner, setOwner, openLead, showToast, setView } = useContext(AppContext)
  const [quickLogTarget, setQuickLogTarget] = useState(null) // { lead, initialType }
  const [showAdd, setShowAdd] = useState(false)
  const [filterTab, setFilterTab] = useState('all')

  const today = new Date()
  const dateStr = today.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
  const owners = settings?.owners || ['Vishvender']
  const cadence = settings?.cadence || { emailFollowUpDays: 3, whatsappFollowUpDays: 3 }

  const myLeads = useMemo(
    () => leads.filter(l => l.owner === owner && l.stage !== 'Customer' && l.stage !== 'Closed Lost'),
    [leads, owner]
  )

  const openPipelineValue = useMemo(
    () => myLeads.reduce((sum, l) => sum + (Number(l.dealValue) || 0), 0),
    [myLeads]
  )

  const { items, newThisWeekCount } = useMemo(() => {
    const queue = []
    const sevenDaysAgo = Date.now() - 7 * 86400000
    let newCount = 0

    myLeads.forEach(lead => {
      const isNew = new Date(lead.createdAt) >= sevenDaysAgo
      if (isNew) newCount++

      const lastAct = lastActivityDate(lead)
      const lastType = lastActivityType(lead)
      const days = daysSince(lastAct)
      const duePast = lead.nextActionDue && new Date(lead.nextActionDue) <= today

      if (duePast) {
        const overdueDays = Math.max(0, daysSince(lead.nextActionDue))
        queue.push({
          lead,
          kind: 'overdue',
          dueLabel: overdueDays === 0 ? 'Today' : `${overdueDays}d overdue`,
          isOverdue: overdueDays > 0,
          sortOrder: 0
        })
        return
      }

      if (lastType === 'Email' && days >= cadence.emailFollowUpDays) {
        queue.push({
          lead,
          kind: 'email',
          dueLabel: `Email · ${days}d ago`,
          isOverdue: false,
          sortOrder: 1
        })
        return
      }

      if ((lastType === 'WhatsApp' || lastType === 'Follow-up') && days >= cadence.whatsappFollowUpDays) {
        queue.push({
          lead,
          kind: 'whatsapp',
          dueLabel: `WhatsApp · ${days}d ago`,
          isOverdue: false,
          sortOrder: 2
        })
        return
      }

      if (['Connected', 'Meeting Done'].includes(lead.stage) && days >= 3) {
        queue.push({
          lead,
          kind: 'overdue',
          dueLabel: `Advance · ${days}d`,
          isOverdue: false,
          sortOrder: 3
        })
        return
      }

      if (!isNew && (!lead.nextAction?.trim() || days >= 7)) {
        queue.push({
          lead,
          kind: 'stale',
          dueLabel: !lead.nextAction?.trim() ? 'No next step' : `Stale · ${days}d`,
          isOverdue: false,
          sortOrder: 4
        })
      }
    })

    queue.sort((a, b) => a.sortOrder - b.sortOrder)
    return { items: queue, newThisWeekCount: newCount }
  }, [myLeads, cadence])

  const filteredItems = useMemo(() => {
    if (filterTab === 'all') return items
    return items.filter(i => i.kind === filterTab)
  }, [items, filterTab])

  const pulseStages = useMemo(() => {
    const stages = (settings?.stages || []).filter(s => s !== 'Closed Lost')
    const counts = stages.map(stage => ({
      stage,
      count: leads.filter(l => l.stage === stage).length
    }))
    const max = Math.max(...counts.map(c => c.count), 1)
    return { counts, max }
  }, [leads, settings])

  const recentMovements = useMemo(() => {
    const events = []
    leads.forEach(l => {
      (l.stageHistory || []).forEach(h => {
        if (h.movedAt) {
          events.push({
            id: h.id || `${l.id}-${h.movedAt}`,
            leadId: l.id,
            company: l.company,
            stage: h.stage,
            movedBy: h.movedBy || l.owner,
            movedAt: h.movedAt
          })
        }
      })
    })
    return events.sort((a, b) => new Date(b.movedAt) - new Date(a.movedAt)).slice(0, 4)
  }, [leads])

  async function snoozeLead(e, lead, days = 2) {
    e.stopPropagation()
    const prevLead = lead
    const prevDue = lead.nextActionDue || null
    const nextDue = new Date(Date.now() + days * 86400000).toISOString()
    upsertLead({ ...lead, nextActionDue: nextDue })
    try {
      const updated = await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: lead.version, nextActionDue: nextDue })
      })
      upsertLead(updated)
      if (showToast) {
        showToast(`Snoozed ${lead.company} +${days}d`, async () => {
          const reverted = await apiFetch(`/api/leads/${lead.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ version: updated.version, nextActionDue: prevDue })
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

  async function markDone(e, lead) {
    e.stopPropagation()
    const prevLead = lead
    const prevDue = lead.nextActionDue || null
    const nextDue = new Date(Date.now() + 3 * 86400000).toISOString()
    const note = lead.nextAction ? `Completed: ${lead.nextAction}` : 'Followed up'
    upsertLead({ ...lead, nextActionDue: nextDue })
    try {
      const [createdAct, updated] = await Promise.all([
        apiFetch(`/api/leads/${lead.id}/activities`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'Follow-up', owner, date: new Date().toISOString(), note })
        }),
        apiFetch(`/api/leads/${lead.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nextActionDue: nextDue })
        })
      ])
      upsertLead({
        ...updated,
        activities: [...(updated.activities || []).filter(a => a.id !== createdAct.id), createdAct]
      })
      if (showToast) {
        showToast(`Logged follow-up for ${lead.company}`, async () => {
          if (createdAct?.id) {
            await apiFetch(`/api/leads/${lead.id}/activities/${createdAct.id}`, { method: 'DELETE' })
          }
          const reverted = await apiFetch(`/api/leads/${lead.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nextActionDue: prevDue })
          })
          upsertLead({
            ...reverted,
            activities: (reverted.activities || []).filter(a => a.id !== createdAct?.id)
          })
        })
      }
    } catch (err) {
      if (err.status === 409 && err.data?.current) upsertLead(err.data.current)
      else upsertLead(prevLead)
      if (showToast) showToast(err.message)
    }
  }

  const pad2 = n => String(n).padStart(2, '0')

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1320, width: '100%' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
            COMMERCIAL / WORKSPACE
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
            Today
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6, fontSize: 13, color: 'var(--muted)' }}>
            <span>{dateStr}</span>
            <span style={{ color: 'var(--border)' }}>|</span>
            <select
              aria-label="Filter Today by owner"
              value={owner}
              onChange={e => setOwner(e.target.value)}
              className="tec-input"
              style={{ padding: '3px 8px', fontSize: 12.5, fontWeight: 600 }}
            >
              {owners.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="tec-btn-primary">
          <Plus size={15} strokeWidth={2.2} />
          New lead
        </button>
      </div>

      {/* Compact Single-Row Summary Strip */}
      <div className="tec-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginBottom: 20 }}>
        <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'baseline', gap: 12, borderRight: '1px solid var(--border)' }}>
          <span className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, color: 'var(--ink)' }}>{pad2(items.length)}</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>ACTIONS DUE</span>
        </div>
        <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'baseline', gap: 12, borderRight: '1px solid var(--border)' }}>
          <span className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, color: 'var(--ink)' }}>{fmtValue(openPipelineValue)}</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>OPEN PIPELINE</span>
        </div>
        <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <span className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, color: 'var(--ink)' }}>{pad2(newThisWeekCount)}</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>NEW THIS WEEK</span>
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="tec-today-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.85fr) minmax(290px, 1fr)', gap: 20, alignItems: 'start' }}>
        {/* Left: Follow-ups Table */}
        <div className="tec-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>Your follow-ups</h2>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'overdue', label: 'Overdue' },
                { id: 'email', label: 'Email' },
                { id: 'whatsapp', label: 'WhatsApp' },
                { id: 'stale', label: 'Stale' },
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 5,
                    border: filterTab === t.id ? '1px solid var(--tec-teal)' : '1px solid var(--border)',
                    background: filterTab === t.id ? 'var(--tec-teal)' : 'var(--surface)',
                    color: filterTab === t.id ? '#FFFFFF' : 'var(--muted)',
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {myLeads.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              No open leads assigned to <strong>{owner}</strong>. Switch owner above or add a new lead.
            </div>
          ) : filteredItems.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              You're caught up for this filter. All active follow-ups are on track.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', background: '#FAFBF9', textAlign: 'left' }}>
                    <th style={thStyle}>Account</th>
                    <th style={thStyle} className="tec-hide-mobile">Business Line</th>
                    <th style={thStyle} className="tec-hide-mobile">Sub-Segment / Stage</th>
                    <th style={thStyle}>Next Action</th>
                    <th style={thStyle}>Due</th>
                    <th style={{ ...thStyle, textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map(({ lead, kind, dueLabel, isOverdue }) => {
                    const catStyle = CAT_BADGE[lead.category] || { bg: 'var(--teal-tint)', color: 'var(--ink)' }
                    const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
                    const defaultLogType = kind === 'whatsapp' ? 'WhatsApp' : kind === 'email' ? 'Email' : 'Call'
                    return (
                      <tr
                        key={lead.id}
                        onClick={() => openLead(lead.id)}
                        style={{
                          borderBottom: '1px solid var(--border)',
                          cursor: 'pointer',
                          borderLeft: isOverdue ? '3px solid var(--danger)' : '3px solid transparent',
                          transition: 'background 0.12s'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#FAFBF9'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{lead.company}</div>
                          {primary && <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{primary.name}</div>}
                        </td>
                        <td style={{ padding: '12px 10px' }} className="tec-hide-mobile">
                          {lead.category ? (
                            <span style={{ fontSize: 11.5, fontWeight: 600, padding: '2px 8px', borderRadius: 4, background: catStyle.bg, color: catStyle.color }}>
                              {lead.category}
                            </span>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '12px 10px', color: 'var(--mid)' }} className="tec-hide-mobile">
                          <div>{lead.product || '—'}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{lead.stage}</div>
                        </td>
                        <td style={{ padding: '12px 10px', maxWidth: 210 }}>
                          <div style={{ color: lead.nextAction ? 'var(--ink)' : 'var(--muted)', fontStyle: lead.nextAction ? 'normal' : 'italic' }}>
                            {lead.nextAction || 'Set next step'}
                          </div>
                        </td>
                        <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            fontSize: 12, fontWeight: isOverdue ? 600 : 500,
                            color: isOverdue ? 'var(--danger)' : 'var(--mid)'
                          }}>
                            {isOverdue && <AlertCircle size={13} />}
                            {dueLabel}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button type="button" onClick={e => markDone(e, lead)} title="Mark follow-up done (+3d)" className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 11.5 }}>
                              <Check size={12} /> Done
                            </button>
                            <button type="button" onClick={e => snoozeLead(e, lead)} title="Snooze 2 days" className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 11.5 }}>
                              <Clock size={12} /> +2d
                            </button>
                            <button type="button" onClick={e => { e.stopPropagation(); setQuickLogTarget({ lead, initialType: defaultLogType }) }} title={`Quick log (${defaultLogType})`} className="tec-btn-secondary" style={{ padding: '4px 8px', fontSize: 11.5, color: 'var(--tec-teal)', borderColor: '#C2DAD7' }}>
                              <MessageSquarePlus size={12} /> Log
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Pipeline Pulse + Recent Movement */}
        <div className="tec-card" style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>Pipeline pulse</h2>
            <button
              type="button"
              onClick={() => setView('pipeline')}
              style={{ background: 'none', border: 'none', color: 'var(--tec-teal)', fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              View pipeline <ArrowRight size={13} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            {pulseStages.counts.slice(0, 6).map((s, idx) => {
              const pct = Math.round((s.count / pulseStages.max) * 100)
              const barColors = ['#637276', '#347F88', '#3A99A1', '#A96C1E', '#347F88', '#386F59']
              return (
                <div key={s.stage} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 28px', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--mid)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.stage}</span>
                  <div style={{ height: 10, background: 'var(--canvas)', borderRadius: 3, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: barColors[idx % barColors.length], borderRadius: 2 }} />
                  </div>
                  <span className="tabular-nums" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)', textAlign: 'right' }}>{s.count}</span>
                </div>
              )
            })}
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginBottom: 10 }}>Recent movement</div>
            {recentMovements.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>No stage movements recorded yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {recentMovements.map(m => (
                  <div
                    key={m.id}
                    onClick={() => openLead(m.leadId)}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--tec-teal)', marginTop: 6, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink)' }}>
                          <strong>{m.company}</strong> moved to {m.stage}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>by {m.movedBy}</div>
                      </div>
                    </div>
                    <span className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{timeAgo(m.movedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} />}
      {quickLogTarget && (
        <QuickLogPanel
          lead={quickLogTarget.lead}
          initialType={quickLogTarget.initialType}
          settings={settings}
          currentOwner={owner}
          onClose={() => setQuickLogTarget(null)}
          onLogged={(updated) => { if (updated) upsertLead(updated) }}
        />
      )}
    </div>
  )
}

const thStyle = {
  padding: '9px 12px',
  fontSize: 11.5,
  fontWeight: 600,
  color: 'var(--muted)',
  whiteSpace: 'nowrap'
}
