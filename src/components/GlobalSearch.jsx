import { useState, useEffect, useRef, useContext } from 'react'
import { AppContext } from '../App.jsx'

const STAGE_CHIP = {
  'Prospected':'#9CA3AF','Outreached':'#3B82F6','Connected':'#8B5CF6',
  'Meeting Done':'#0D9488','Site Audit':'#D97706','Proposal Sent':'#EA580C',
  'Negotiation':'#DC2626','Pilot':'#16A34A','Customer':'#166534'
}

export default function GlobalSearch({ onClose }) {
  const { leads, openLead } = useContext(AppContext)
  const [query, setQuery] = useState('')
  const inputRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const results = query.trim().length < 2 ? [] : leads.filter(l => {
    const q = query.toLowerCase()
    return (
      l.company?.toLowerCase().includes(q) ||
      l.product?.toLowerCase().includes(q) ||
      l.industry?.toLowerCase().includes(q) ||
      l.notes?.toLowerCase().includes(q) ||
      l.contacts?.some(c => c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q))
    )
  }).slice(0, 10)

  function pick(lead) {
    openLead(lead.id)
    onClose()
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 300 }} />
      <div style={{
        position: 'fixed', top: '18%', left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 560, zIndex: 301,
        background: 'var(--white)', borderRadius: 14, overflow: 'hidden',
        boxShadow: '0 24px 80px rgba(0,0,0,0.25)'
      }}>
        {/* Search input */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--border)', gap: 10 }}>
          <span style={{ fontSize: 18, color: 'var(--muted)' }}>🔍</span>
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}
            placeholder="Search company, contact, notes..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, color: 'var(--deep)', background: 'transparent' }}
          />
          {query && (
            <button onClick={() => setQuery('')} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 18 }}>×</button>
          )}
          <kbd style={{ fontSize: 11, color: 'var(--muted)', background: 'var(--surface)', padding: '2px 6px', borderRadius: 4, border: '1px solid var(--border)' }}>ESC</kbd>
        </div>

        {/* Results */}
        {results.length > 0 && (
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {results.map((lead, i) => {
              const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
              const stageColor = STAGE_CHIP[lead.stage] || '#9CA3AF'
              return (
                <div
                  key={lead.id}
                  onClick={() => pick(lead)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '12px 18px', cursor: 'pointer', borderBottom: i < results.length - 1 ? '1px solid var(--border)' : 'none',
                    transition: 'background 0.1s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--surface)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--deep)' }}>{lead.company}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: stageColor, background: stageColor + '1A', padding: '1px 6px', borderRadius: 10 }}>{lead.stage}</span>
                      {lead.category && <span style={{ fontSize: 10, color: 'var(--muted)' }}>{lead.category}</span>}
                    </div>
                    {primary && <div style={{ fontSize: 12, color: 'var(--muted)' }}>👤 {primary.name}{primary.title ? ` · ${primary.title}` : ''}</div>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'right' }}>
                    <div>{lead.owner}</div>
                    {lead.dealValue && <div style={{ fontWeight: 600, color: 'var(--deep)', fontSize: 11 }}>
                      ₹{(lead.dealValue / 100000).toFixed(1)}L
                    </div>}
                  </div>
                  <span style={{ color: 'var(--muted)', fontSize: 16 }}>→</span>
                </div>
              )
            })}
          </div>
        )}

        {query.trim().length >= 2 && results.length === 0 && (
          <div style={{ padding: '28px 18px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            No leads found for "{query}"
          </div>
        )}

        {query.trim().length < 2 && (
          <div style={{ padding: '16px 18px', color: 'var(--muted)', fontSize: 12 }}>
            Start typing to search across all leads, contacts, and notes.
            <div style={{ marginTop: 8 }}>
              <kbd style={kbdStyle}>⌘K</kbd> to open · <kbd style={kbdStyle}>ESC</kbd> to close · <kbd style={kbdStyle}>Enter</kbd> to open first result
            </div>
          </div>
        )}
      </div>
    </>
  )
}

const kbdStyle = { fontSize: 11, color: 'var(--mid)', background: 'var(--surface)', padding: '2px 6px', borderRadius: 4, border: '1px solid var(--border)', fontFamily: 'monospace' }
