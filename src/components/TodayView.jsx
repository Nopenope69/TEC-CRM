import { useContext, useMemo } from 'react'
import { AppContext } from '../App.jsx'

const s = {
  page: { padding: '28px 32px', maxWidth: 900 },
  header: { marginBottom: 24 },
  title: { fontSize: 22, fontWeight: 700, color: 'var(--deep)' },
  subtitle: { fontSize: 13, color: 'var(--muted)', marginTop: 4 },
  section: { marginBottom: 32 },
  sectionHead: {
    display: 'flex', alignItems: 'center', gap: 8,
    marginBottom: 14, paddingBottom: 10,
    borderBottom: '1px solid var(--border)'
  },
  sectionTitle: { fontSize: 13, fontWeight: 700, color: 'var(--mid)', textTransform: 'uppercase', letterSpacing: '0.04em' },
  count: (color) => ({
    background: color, color: 'var(--white)', fontSize: 11, fontWeight: 700,
    borderRadius: 10, padding: '1px 7px', marginLeft: 2
  }),
  empty: { fontSize: 13, color: 'var(--muted)', padding: '12px 0' },
  card: {
    background: 'var(--white)', border: '1px solid var(--border)',
    borderRadius: 10, padding: '14px 16px', marginBottom: 10,
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    cursor: 'pointer', transition: 'box-shadow 0.15s'
  },
  cardLeft: { flex: 1 },
  company: { fontWeight: 600, fontSize: 14, color: 'var(--deep)' },
  meta: { fontSize: 12, color: 'var(--muted)', marginTop: 3 },
  actionTag: (color, bg) => ({
    fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 20,
    background: bg, color: color, whiteSpace: 'nowrap', marginLeft: 12, flexShrink: 0
  }),
  stageChip: (stage) => {
    const colors = {
      'Prospected': ['#6B7280', '#F3F4F6'],
      'Outreached': ['#2563EB', '#DBEAFE'],
      'Connected': ['#7C3AED', '#EDE9FE'],
      'Meeting Done': ['#0D9488', '#CCFBF1'],
      'Site Audit': ['#D97706', '#FEF3C7'],
      'Proposal Sent': ['#EA580C', '#FFEDD5'],
      'Negotiation': ['#DC2626', '#FEE2E2'],
      'Pilot': ['#15803D', '#DCFCE7'],
      'Customer': ['#166534', '#BBF7D0'],
    }
    const [color, bg] = colors[stage] || ['#6B7280', '#F3F4F6']
    return { fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20, background: bg, color, display: 'inline-block' }
  }
}

function daysSince(dateStr) {
  if (!dateStr) return 999
  return Math.floor((Date.now() - new Date(dateStr)) / (1000 * 60 * 60 * 24))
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

export default function TodayView() {
  const { leads, settings, owner, openLead } = useContext(AppContext)

  const today = new Date()
  const dateStr = today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const myLeads = leads.filter(l => l.owner === owner && l.stage !== 'Customer')

  const cadence = settings?.cadence || { emailFollowUpDays: 3, whatsappFollowUpDays: 3 }

  const { emailFollowUp, whatsappFollowUp, advanceReady, newLeads } = useMemo(() => {
    const emailFollowUp = []
    const whatsappFollowUp = []
    const advanceReady = []
    const newLeads = []
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000

    myLeads.forEach(lead => {
      // New this week
      if (new Date(lead.createdAt) >= sevenDaysAgo) {
        newLeads.push(lead)
        return
      }

      const lastAct = lastActivityDate(lead)
      const lastType = lastActivityType(lead)
      const days = daysSince(lastAct)

      // Email follow-up: last activity was Email, 3+ days ago
      if (lastType === 'Email' && days >= cadence.emailFollowUpDays) {
        emailFollowUp.push({ lead, days })
        return
      }

      // WhatsApp follow-up: last was WhatsApp (or Email+already done email), 3+ days ago
      if ((lastType === 'WhatsApp' || lastType === 'Follow-up') && days >= cadence.whatsappFollowUpDays) {
        whatsappFollowUp.push({ lead, days })
        return
      }

      // Advance ready: in Connected or Meeting Done for 3+ days — suggest moving
      if (['Connected', 'Meeting Done'].includes(lead.stage) && days >= 3) {
        advanceReady.push({ lead, days })
      }
    })

    // Also surface overdue nextAction items
    myLeads.forEach(lead => {
      if (lead.nextActionDue && new Date(lead.nextActionDue) <= today) {
        const alreadyIn = [...emailFollowUp, ...whatsappFollowUp, ...advanceReady].some(x => x.lead.id === lead.id)
        const isNew = newLeads.some(l => l.id === lead.id)
        if (!alreadyIn && !isNew) {
          advanceReady.push({ lead, days: daysSince(lead.nextActionDue), overdue: true })
        }
      }
    })

    return { emailFollowUp, whatsappFollowUp, advanceReady, newLeads }
  }, [myLeads, cadence])

  const totalActions = emailFollowUp.length + whatsappFollowUp.length + advanceReady.length

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.title}>Good morning, {owner} 👋</div>
        <div style={s.subtitle}>{dateStr} · {totalActions} action{totalActions !== 1 ? 's' : ''} today</div>
      </div>

      {/* Email Follow-ups */}
      <div style={s.section}>
        <div style={s.sectionHead}>
          <span style={s.sectionTitle}>Send Email</span>
          {emailFollowUp.length > 0 && <span style={s.count('var(--blue)')}>emailFollowUp.length</span>}
        </div>
        {emailFollowUp.length === 0
          ? <div style={s.empty}>No email follow-ups due — you're caught up.</div>
          : emailFollowUp.map(({ lead, days }) => (
            <ActionCard key={lead.id} lead={lead} days={days} action="Send Email" actionColor="var(--blue)" actionBg="var(--blue-light)" onClick={() => openLead(lead.id)} />
          ))
        }
      </div>

      {/* WhatsApp Follow-ups */}
      <div style={s.section}>
        <div style={s.sectionHead}>
          <span style={s.sectionTitle}>Send WhatsApp</span>
          {whatsappFollowUp.length > 0 && <span style={s.count('#16A34A')}>whatsappFollowUp.length</span>}
        </div>
        {whatsappFollowUp.length === 0
          ? <div style={s.empty}>No WhatsApp follow-ups due.</div>
          : whatsappFollowUp.map(({ lead, days }) => (
            <ActionCard key={lead.id} lead={lead} days={days} action="WhatsApp" actionColor="#16A34A" actionBg="var(--green-light)" onClick={() => openLead(lead.id)} />
          ))
        }
      </div>

      {/* Advance / Overdue */}
      <div style={s.section}>
        <div style={s.sectionHead}>
          <span style={s.sectionTitle}>Ready to Advance / Overdue</span>
          {advanceReady.length > 0 && <span style={s.count('var(--amber)')}>advanceReady.length</span>}
        </div>
        {advanceReady.length === 0
          ? <div style={s.empty}>Nothing overdue.</div>
          : advanceReady.map(({ lead, days, overdue }) => (
            <ActionCard
              key={lead.id} lead={lead} days={days}
              action={overdue ? 'Overdue' : 'Advance Stage'}
              actionColor={overdue ? 'var(--red)' : 'var(--teal-dark)'}
              actionBg={overdue ? 'var(--red-light)' : 'var(--teal-light)'}
              onClick={() => openLead(lead.id)}
            />
          ))
        }
      </div>

      {/* New This Week */}
      {newLeads.length > 0 && (
        <div style={s.section}>
          <div style={s.sectionHead}>
            <span style={s.sectionTitle}>New This Week</span>
            <span style={s.count('var(--purple)')}>newLeads.length</span>
          </div>
          {newLeads.map(lead => (
            <ActionCard key={lead.id} lead={lead} days={0} action="New" actionColor="var(--purple)" actionBg="var(--purple-light)" onClick={() => openLead(lead.id)} />
          ))}
        </div>
      )}
    </div>
  )
}

function ActionCard({ lead, days, action, actionColor, actionBg, onClick }) {
  const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
  return (
    <div style={s.card} onClick={onClick}
      onMouseEnter={e => e.currentTarget.style.boxShadow = '0 2px 12px rgba(0,0,0,0.08)'}
      onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}
    >
      <div style={s.cardLeft}>
        <div style={s.company}>{lead.company}</div>
        <div style={s.meta}>
          <span style={s.stageChip(lead.stage)}>{lead.stage}</span>
          {' · '}
          {lead.category} · {lead.product}
          {primary && ` · ${primary.name}`}
          {days > 0 && ` · Last activity ${days}d ago`}
        </div>
        {lead.nextAction && (
          <div style={{ fontSize: 12, color: 'var(--mid)', marginTop: 5, fontStyle: 'italic' }}>
            Next: {lead.nextAction}
          </div>
        )}
      </div>
      <div style={s.actionTag(actionColor, actionBg)}>{action}</div>
    </div>
  )
}
