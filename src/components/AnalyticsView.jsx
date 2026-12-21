import { useContext, useMemo, useState } from 'react'
import { AppContext } from '../App.jsx'

const DEFAULT_STAGES = ['Prospected','Outreached','Connected','Meeting Done','Site Audit','Proposal Sent','Negotiation','Pilot','Customer']
const STAGE_PROB = { 'Prospected':5,'Outreached':10,'Connected':20,'Meeting Done':30,'Site Audit':40,'Proposal Sent':50,'Negotiation':70,'Pilot':85,'Customer':100 }
const STAGE_COLORS = ['#9CA3AF','#3B82F6','#8B5CF6','#0D9488','#D97706','#EA580C','#DC2626','#16A34A','#166534']
const CAT_COLORS = { ESS:'#0D9488', Mobility:'#3B82F6', MHE:'#D97706', VPP:'#8B5CF6' }

function fmtValue(v) {
  if (!v || isNaN(v) || v === 0) return '—'
  const n = Number(v)
  if (n >= 10000000) return `₹${(n/10000000).toFixed(1)}Cr`
  if (n >= 100000) return `₹${(n/100000).toFixed(1)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

function avgDaysInStage(leads, stage) {
  const relevant = leads.filter(l => {
    const h = l.stageHistory || []
    return h.some(s => s.stage === stage)
  })
  if (!relevant.length) return 0
  const durations = relevant.map(l => {
    const h = l.stageHistory || []
    const entry = h.find(s => s.stage === stage)
    if (!entry) return 0
    const idx = h.indexOf(entry)
    const exitDate = h[idx + 1] ? new Date(h[idx + 1].movedAt) : new Date()
    return (exitDate - new Date(entry.movedAt)) / (1000 * 60 * 60 * 24)
  })
  return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
}

// Simple horizontal bar
function HBar({ label, value, max, color, suffix = '', sublabel = '' }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 12, color: 'var(--mid)', fontWeight: 500 }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--deep)' }}>{value}{suffix}</span>
      </div>
      <div style={{ height: 8, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 4, transition: 'width 0.4s ease' }} />
      </div>
      {sublabel && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sublabel}</div>}
    </div>
  )
}

function KpiCard({ label, value, sub, color = 'var(--teal)' }) {
  return (
    <div style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 10, padding: '16px 20px', flex: 1, minWidth: 130 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color, marginBottom: 3 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</div>}
    </div>
  )
}

function Card({ title, children, style = {} }) {
  return (
    <div style={{ background: 'var(--white)', border: '1px solid var(--border)', borderRadius: 10, padding: '18px 20px', ...style }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--deep)', marginBottom: 16 }}>{title}</div>
      {children}
    </div>
  )
}

export default function AnalyticsView() {
  const { leads, settings, openLead } = useContext(AppContext)
  const [period, setPeriod] = useState(30)

  const stats = useMemo(() => {
    const now = new Date()
    const cutoff = new Date(now - period * 24 * 60 * 60 * 1000)

    const totalLeads = leads.length
    const customers = leads.filter(l => l.stage === 'Customer')
    const lostLeads = leads.filter(l => l.stage === 'Closed Lost')
    const closedCount = customers.length + lostLeads.length
    const winRate = closedCount > 0
      ? Math.round((customers.length / closedCount) * 100)
      : (totalLeads > 0 ? Math.round((customers.length / totalLeads) * 100) : 0)

    const lossMap = {}
    lostLeads.forEach(l => {
      const r = l.lossReason || 'Other'
      lossMap[r] = (lossMap[r] || 0) + 1
    })
    const lossByReason = Object.entries(lossMap).sort((a, b) => b[1] - a[1])

    const activeLeadsWithValue = leads.filter(l => l.dealValue && !isNaN(l.dealValue) && l.stage !== 'Closed Lost' && l.stage !== 'Customer')
    const totalPipeline = activeLeadsWithValue.reduce((s, l) => s + Number(l.dealValue), 0)
    const weightedPipeline = activeLeadsWithValue.reduce((s, l) => s + Number(l.dealValue) * (STAGE_PROB[l.stage] || 0) / 100, 0)

    const stages = settings?.stages?.length ? settings.stages : DEFAULT_STAGES

    // Stage funnel
    const funnel = stages.map((stage, i) => ({
      stage,
      count: leads.filter(l => l.stage === stage).length,
      value: leads.filter(l => l.stage === stage).reduce((s, l) => s + Number(l.dealValue || 0), 0),
      color: STAGE_COLORS[i % STAGE_COLORS.length]
    }))

    // Stage velocity
    const velocity = stages.map((stage, i) => ({
      stage,
      avgDays: avgDaysInStage(leads, stage),
      color: STAGE_COLORS[i % STAGE_COLORS.length]
    }))

    // Stage-to-stage conversion (based on how many leads ever reached each stage)
    const reached = stage => leads.filter(l => (l.stageHistory || []).some(s => s.stage === stage)).length
    const conversion = stages.slice(0, -1).map((stage, i) => {
      const from = reached(stage)
      const to = reached(stages[i + 1])
      return { from, to: stages[i + 1], fromLabel: stage, rate: from > 0 ? Math.round((to / from) * 100) : 0, fromCount: from, toCount: to }
    }).map(c => ({ ...c, from: c.fromLabel }))

    // Avg sales cycle: created → reached Customer, for won deals
    const wonCycles = customers.map(l => {
      const h = l.stageHistory || []
      const won = h.find(s => s.stage === 'Customer')
      if (!won) return null
      return (new Date(won.movedAt) - new Date(l.createdAt)) / 86400000
    }).filter(v => v != null && v >= 0)
    const avgSalesCycle = wonCycles.length ? Math.round(wonCycles.reduce((a, b) => a + b, 0) / wonCycles.length) : 0

    // Slippage: deals whose expected close date has been pushed later
    const openStages = stages.filter(s => s !== 'Customer' && s !== 'Closed Lost')
    const slipped = leads
      .filter(l => (l.slippageCount || 0) > 0)
      .map(l => ({
        company: l.company, stage: l.stage, owner: l.owner,
        count: l.slippageCount || 0, days: l.slippageDays || 0,
        dealValue: Number(l.dealValue || 0), expectedCloseDate: l.expectedCloseDate,
        open: openStages.includes(l.stage)
      }))
      .sort((a, b) => b.days - a.days)
    const slippedOpen = slipped.filter(s => s.open)
    const totalSlipDays = slipped.reduce((s, d) => s + d.days, 0)
    const avgSlipDays = slipped.length ? Math.round(totalSlipDays / slipped.length) : 0
    const slippageStats = { slipped, slippedOpen, avgSlipDays, dealsSlipped: slipped.length, openSlipped: slippedOpen.length }

    // Activities in period
    const allActivities = []
    leads.forEach(l => l.activities?.forEach(a => {
      if (new Date(a.date) >= cutoff) allActivities.push({ ...a, company: l.company, owner: l.owner })
    }))

    const byType = {}
    allActivities.forEach(a => { byType[a.type] = (byType[a.type] || 0) + 1 })
    const actByType = Object.entries(byType).sort((a, b) => b[1] - a[1])

    // Owner breakdown (Rep Accountability Scorecard)
    const sevenDaysAgo = new Date(now - 7 * 86400000)
    const thirtyDaysAhead = new Date(now.getTime() + 30 * 86400000)
    const owners = settings?.owners || []
    const ownerStats = owners.map(owner => {
      const ownerLeads = leads.filter(l => l.owner === owner)
      const openLeads = ownerLeads.filter(l => l.stage !== 'Customer' && l.stage !== 'Closed Lost')
      const activities7d = ownerLeads.reduce((sum, l) => (
        sum + (l.activities || []).filter(a => new Date(a.date) >= sevenDaysAgo).length
      ), 0)
      const pipeline = openLeads.filter(l => l.dealValue).reduce((s, l) => s + Number(l.dealValue), 0)
      const overdue = openLeads.filter(l => l.nextActionDue && new Date(l.nextActionDue) < now).length
      const missingNext = openLeads.filter(l => !l.nextAction?.trim()).length
      return { owner, openDeals: openLeads.length, activities7d, pipeline, overdue, missingNext }
    })

    // Closing Next 30 Days & At-Risk Late-Stage Deals
    const lateStages = new Set(['Site Audit', 'Proposal Sent', 'Negotiation', 'Pilot'])
    const watchDeals = leads
      .filter(l => l.stage !== 'Customer' && l.stage !== 'Closed Lost')
      .map(l => {
        const sortedActs = [...(l.activities || [])].sort((a, b) => new Date(b.date) - new Date(a.date))
        const lastActDate = sortedActs[0]?.date || l.updatedAt || l.createdAt
        const silentDays = Math.floor((now - new Date(lastActDate)) / 86400000)
        const closeDate = l.expectedCloseDate ? new Date(l.expectedCloseDate) : null
        const closingSoon = Boolean(closeDate && closeDate <= thirtyDaysAhead)
        const atRisk = lateStages.has(l.stage) && silentDays >= 7
        return {
          id: l.id,
          company: l.company,
          owner: l.owner,
          stage: l.stage,
          dealValue: Number(l.dealValue || 0),
          expectedCloseDate: l.expectedCloseDate,
          silentDays,
          closingSoon,
          atRisk,
        }
      })
      .filter(d => d.closingSoon || d.atRisk)
      .sort((a, b) => (b.dealValue - a.dealValue) || (b.silentDays - a.silentDays))

    // Category breakdown
    const categories = settings?.categories || []
    const catStats = categories.map(cat => {
      const catLeads = leads.filter(l => l.category === cat)
      const pipeline = catLeads.filter(l => l.dealValue).reduce((s, l) => s + Number(l.dealValue), 0)
      const customers = catLeads.filter(l => l.stage === 'Customer').length
      return { cat, leads: catLeads.length, pipeline, customers }
    })

    // New leads per week (last 8 weeks)
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const end = new Date(now - i * 7 * 24 * 60 * 60 * 1000)
      const start = new Date(now - (i + 1) * 7 * 24 * 60 * 60 * 1000)
      const count = leads.filter(l => {
        const d = new Date(l.createdAt)
        return d >= start && d < end
      }).length
      const label = `W-${i === 0 ? 'now' : i}`
      return { label, count, start, end }
    }).reverse()

    return { totalLeads, customersCount: customers.length, lostCount: lostLeads.length, lossByReason, winRate, totalPipeline, weightedPipeline, funnel, velocity, conversion, avgSalesCycle, slippageStats, actByType, ownerStats, watchDeals, catStats, weeks, allActivities }
  }, [leads, settings, period])

  const maxFunnel = Math.max(...stats.funnel.map(f => f.count), 1)
  const maxVelocity = Math.max(...stats.velocity.map(v => v.avgDays), 1)
  const maxActType = Math.max(...stats.actByType.map(a => a[1]), 1)
  const maxWeek = Math.max(...stats.weeks.map(w => w.count), 1)

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: '24px 32px', background: 'var(--canvas)', maxWidth: 1320, width: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            COMMERCIAL / ANALYTICS
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-0.02em' }}>Analytics</h1>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[7, 30, 90].map(d => (
            <button key={d} type="button" onClick={() => setPeriod(d)} style={{
              padding: '5px 12px', borderRadius: 6,
              border: period === d ? '1px solid var(--tec-teal)' : '1px solid var(--border)',
              fontSize: 12, fontWeight: 600, cursor: 'pointer',
              background: period === d ? 'var(--tec-teal)' : 'var(--surface)',
              color: period === d ? '#FFFFFF' : 'var(--mid)'
            }}>Last {d}d</button>
          ))}
        </div>
      </div>

      {/* Compact KPI strip */}
      <div className="tec-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', marginBottom: 20, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderRight: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Total Leads</div>
          <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)' }}>{stats.totalLeads}</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{stats.customersCount} customers</div>
        </div>
        <div style={{ padding: '14px 18px', borderRight: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Open Pipeline</div>
          <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)' }}>{fmtValue(stats.totalPipeline)}</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Active deals with value</div>
        </div>
        <div style={{ padding: '14px 18px', borderRight: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Weighted Pipeline</div>
          <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: 'var(--tec-teal)' }}>{fmtValue(stats.weightedPipeline)}</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Value × stage probability</div>
        </div>
        <div style={{ padding: '14px 18px', borderRight: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Win Rate</div>
          <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: stats.winRate > 10 ? 'var(--success)' : 'var(--warning)' }}>{stats.winRate}%</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{stats.customersCount} won · {stats.lostCount} lost</div>
        </div>
        <div style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Activities</div>
          <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)' }}>{stats.allActivities.length}</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Last {period} days</div>
        </div>
      </div>

      {/* Row 2: Funnel + Activity by type */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
        <Card title="Pipeline Funnel">
          {stats.funnel.map(f => (
            <HBar key={f.stage} label={f.stage} value={f.count} max={maxFunnel} color={f.color}
              sublabel={f.value > 0 ? fmtValue(f.value) : undefined} />
          ))}
        </Card>

        <Card title={`Activity by Type — last ${period}d`}>
          {stats.actByType.length === 0
            ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>No activities in this period.</div>
            : stats.actByType.map(([type, count]) => (
              <HBar key={type} label={type} value={count} max={maxActType} color="#7C3AED" />
            ))
          }
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--deep)', margin: '20px 0 10px', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            Closed Lost Reasons ({stats.lostCount})
          </div>
          {stats.lossByReason.length === 0
            ? <div style={{ color: 'var(--muted)', fontSize: 12 }}>No deals marked Closed Lost yet.</div>
            : stats.lossByReason.map(([reason, count]) => (
              <HBar key={reason} label={reason} value={count} max={Math.max(...stats.lossByReason.map(x => x[1]), 1)} color="#DC2626" />
            ))
          }
        </Card>
      </div>

      {/* Row 3: Stage velocity + Owner comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
        <Card title="Stage Velocity — avg days per stage">
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 12 }}>
            How long leads typically spend in each stage before moving forward. Avg sales cycle (new → Customer): <b style={{ color: 'var(--deep)' }}>{stats.avgSalesCycle > 0 ? `${stats.avgSalesCycle} days` : '—'}</b>
          </div>
          {stats.velocity.map(v => (
            <HBar key={v.stage} label={v.stage} value={v.avgDays} max={maxVelocity} color={v.avgDays > 30 ? '#DC2626' : v.avgDays > 14 ? '#D97706' : '#0D9488'} suffix=" days" />
          ))}
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--deep)', margin: '16px 0 10px' }}>Stage-to-Stage Conversion</div>
          {stats.conversion.map(c => (
            <div key={c.from} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 11, color: 'var(--mid)' }}>{c.from} → {c.to}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: c.rate >= 60 ? '#16A34A' : c.rate >= 30 ? '#D97706' : '#DC2626' }}>
                {c.rate}% <span style={{ fontSize: 10, fontWeight: 500, color: 'var(--muted)' }}>({c.toCount}/{c.fromCount})</span>
              </span>
            </div>
          ))}
        </Card>

        <Card title="Rep Accountability Scorecard">
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--muted)' }}>
                  <th style={{ padding: '7px 8px', fontWeight: 600 }}>Owner</th>
                  <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>Open</th>
                  <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>Pipeline</th>
                  <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>Acts (7d)</th>
                  <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>Overdue</th>
                  <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>No Next</th>
                </tr>
              </thead>
              <tbody>
                {stats.ownerStats.map(o => (
                  <tr key={o.owner} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '9px 8px', fontWeight: 600, color: 'var(--ink)' }}>{o.owner}</td>
                    <td className="tabular-nums" style={{ padding: '9px 8px', textAlign: 'right' }}>{o.openDeals}</td>
                    <td className="tabular-nums" style={{ padding: '9px 8px', textAlign: 'right', fontWeight: 600, color: 'var(--tec-teal)' }}>{fmtValue(o.pipeline)}</td>
                    <td className="tabular-nums" style={{ padding: '9px 8px', textAlign: 'right' }}>{o.activities7d}</td>
                    <td className="tabular-nums" style={{ padding: '9px 8px', textAlign: 'right', fontWeight: o.overdue > 0 ? 700 : 400, color: o.overdue > 0 ? 'var(--danger)' : 'var(--muted)' }}>{o.overdue}</td>
                    <td className="tabular-nums" style={{ padding: '9px 8px', textAlign: 'right', fontWeight: o.missingNext > 0 ? 700 : 400, color: o.missingNext > 0 ? 'var(--warning)' : 'var(--muted)' }}>{o.missingNext}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Row 3.2: Closing Next 30 Days & At-Risk Deals */}
      <div style={{ marginBottom: 16 }}>
        <Card title={`Closing Next 30 Days & At-Risk Deals (${stats.watchDeals.length})`}>
          {stats.watchDeals.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>No deals closing in the next 30 days or stalled in late stages.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--muted)' }}>
                    <th style={{ padding: '7px 8px', fontWeight: 600 }}>Company</th>
                    <th style={{ padding: '7px 8px', fontWeight: 600 }}>Owner</th>
                    <th style={{ padding: '7px 8px', fontWeight: 600 }}>Stage</th>
                    <th style={{ padding: '7px 8px', fontWeight: 600, textAlign: 'right' }}>Deal Value</th>
                    <th style={{ padding: '7px 8px', fontWeight: 600 }}>Expected Close</th>
                    <th style={{ padding: '7px 8px', fontWeight: 600 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.watchDeals.slice(0, 12).map(d => (
                    <tr
                      key={d.id}
                      onClick={() => openLead(d.id)}
                      style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                      onMouseEnter={e => e.currentTarget.style.background = '#FAFBF9'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ padding: '8px', fontWeight: 600, color: 'var(--ink)' }}>{d.company}</td>
                      <td style={{ padding: '8px', color: 'var(--mid)' }}>{d.owner}</td>
                      <td style={{ padding: '8px', color: 'var(--mid)' }}>{d.stage}</td>
                      <td className="tabular-nums" style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>{fmtValue(d.dealValue)}</td>
                      <td className="tabular-nums" style={{ padding: '8px', color: 'var(--mid)' }}>
                        {d.expectedCloseDate ? new Date(d.expectedCloseDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}
                      </td>
                      <td style={{ padding: '8px' }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {d.closingSoon && (
                            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--tec-teal)', background: 'var(--teal-tint)', padding: '1px 6px', borderRadius: 4 }}>
                              Closing ≤30d
                            </span>
                          )}
                          {d.atRisk && (
                            <span className="tabular-nums" style={{ fontSize: 11, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-light)', padding: '1px 6px', borderRadius: 4 }}>
                              Silent {d.silentDays}d
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Row 3.5: Slippage */}
      <div style={{ marginBottom: 16 }}>
        <Card title="Close-Date Slippage — deals whose expected close keeps getting pushed">
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
            <KpiCard label="Deals Slipped" value={stats.slippageStats.dealsSlipped} sub={`${stats.slippageStats.openSlipped} still open`} color="#DC2626" />
            <KpiCard label="Avg Slip" value={`${stats.slippageStats.avgSlipDays}d`} sub="Per slipped deal" color="#D97706" />
          </div>
          {stats.slippageStats.slipped.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13 }}>No deals have slipped their close date. Clean forecast.</div>
          ) : (
            <div>
              <div style={{ display: 'flex', fontSize: 10, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em', padding: '0 4px 6px', borderBottom: '1px solid var(--border)' }}>
                <span style={{ flex: 2 }}>Company</span>
                <span style={{ flex: 1.4 }}>Stage</span>
                <span style={{ flex: 1 }}>Owner</span>
                <span style={{ width: 70, textAlign: 'right' }}>Slips</span>
                <span style={{ width: 90, textAlign: 'right' }}>Days Late</span>
                <span style={{ width: 90, textAlign: 'right' }}>Value</span>
              </div>
              {stats.slippageStats.slipped.slice(0, 12).map((s, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', fontSize: 12, padding: '7px 4px', borderBottom: '1px solid var(--border)', opacity: s.open ? 1 : 0.55 }}>
                  <span style={{ flex: 2, fontWeight: 600, color: 'var(--deep)' }}>{s.company}</span>
                  <span style={{ flex: 1.4, color: 'var(--mid)' }}>{s.stage}</span>
                  <span style={{ flex: 1, color: 'var(--mid)' }}>{s.owner}</span>
                  <span style={{ width: 70, textAlign: 'right', color: 'var(--mid)' }}>{s.count}×</span>
                  <span style={{ width: 90, textAlign: 'right', fontWeight: 700, color: s.days > 30 ? '#DC2626' : '#D97706' }}>+{s.days}d</span>
                  <span style={{ width: 90, textAlign: 'right', color: 'var(--deep)' }}>{fmtValue(s.dealValue)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Row 4: Category breakdown + New leads trend */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Card title="Category Breakdown">
          {stats.catStats.map(c => (
            <div key={c.cat} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: CAT_COLORS[c.cat] || 'var(--teal)', display: 'inline-block', flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--deep)', flex: 1 }}>{c.cat}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{c.leads} leads · {c.customers} customers</span>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${stats.totalLeads > 0 ? (c.leads / stats.totalLeads) * 100 : 0}%`, background: CAT_COLORS[c.cat] || 'var(--teal)', borderRadius: 3 }} />
              </div>
              {c.pipeline > 0 && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{fmtValue(c.pipeline)} pipeline value</div>}
            </div>
          ))}
        </Card>

        <Card title="New Leads — weekly trend">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 140, justifyContent: 'space-around', padding: '0 4px', marginBottom: 8 }}>
            {stats.weeks.map((w, i) => {
              const h = maxWeek > 0 ? Math.max((w.count / maxWeek) * 120, w.count > 0 ? 8 : 2) : 2
              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, gap: 4 }}>
                  {w.count > 0 && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--deep)' }}>{w.count}</span>}
                  <div style={{ width: '100%', maxWidth: 32, height: h, background: i === stats.weeks.length - 1 ? 'var(--teal)' : '#BFDBFE', borderRadius: '3px 3px 0 0', transition: 'height 0.3s ease' }} />
                  <span style={{ fontSize: 9, color: 'var(--muted)', textAlign: 'center' }}>{w.label}</span>
                </div>
              )
            })}
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>
            {stats.weeks[stats.weeks.length - 1]?.count || 0} new leads this week
          </div>
        </Card>
      </div>
    </div>
  )
}
