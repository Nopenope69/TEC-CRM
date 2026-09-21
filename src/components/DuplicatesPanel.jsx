import { useContext, useState } from 'react'
import { AppContext } from '../App.jsx'

// Read-only duplicate finder backed by GET /api/possible-duplicates.
// Merging is deliberately manual: open both leads, copy across notes/contacts,
// then delete the loser from its LeadDetail page.

export default function DuplicatesPanel() {
  const { openLead } = useContext(AppContext)
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function scan() {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/possible-duplicates')
      if (!res.ok) throw new Error(`Scan failed (${res.status})`)
      setData(await res.json())
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  return (
    <div>
      <p style={hint}>Looks for leads whose names match once case, punctuation, “Pvt Ltd”-style suffixes and generic words (“Engineering”, “Material Handling”…) are ignored, including “A / B” aliases and one-letter typos. It only flags — nothing is merged or deleted for you.</p>
      <button style={btnSec} onClick={scan} disabled={busy}>{busy ? 'Scanning…' : data ? 'Scan again' : 'Find duplicate leads'}</button>
      {error && <div style={{ ...hint, color: '#B91C1C', marginTop: 10 }}>{error}</div>}

      {data && (
        <div style={{ marginTop: 16 }}>
          <div style={h}>Exact duplicates ({data.exact.length})</div>
          {data.exact.length === 0 && <div style={hint}>None found across {data.totalLeads} leads.</div>}
          {data.exact.map((p, i) => <Pair key={'e' + i} pair={p} openLead={openLead} />)}

          <div style={{ ...h, marginTop: 18 }}>Similar names ({data.similar.length})</div>
          {data.similar.length === 0 && <div style={hint}>None found.</div>}
          {data.similar.map((p, i) => <Pair key={'s' + i} pair={p} openLead={openLead} showScore />)}
        </div>
      )}
    </div>
  )
}

function Pair({ pair, openLead, showScore }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
      <Side lead={pair.a} openLead={openLead} />
      <span style={{ color: 'var(--muted)' }}>↔{showScore ? ` ${Math.round(pair.score * 100)}%` : ''}</span>
      <Side lead={pair.b} openLead={openLead} />
    </div>
  )
}

function Side({ lead, openLead }) {
  return (
    <button onClick={() => openLead(lead.id)} title="Open this lead"
      style={{ flex: 1, textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', padding: 0, minWidth: 0 }}>
      <div style={{ color: 'var(--teal-dark)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lead.company}</div>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{[lead.stage, lead.owner, lead.product].filter(Boolean).join(' · ')}</div>
    </button>
  )
}

const h = { fontSize: 13, fontWeight: 700, color: 'var(--deep)', marginBottom: 6 }
const hint = { fontSize: 12, color: 'var(--muted)', marginBottom: 10 }
const btnSec = { padding: '7px 14px', background: 'var(--white)', color: 'var(--mid)', border: '1px solid var(--border)', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer' }
