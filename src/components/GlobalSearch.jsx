import { useState, useEffect, useRef, useContext } from 'react'
import { Search, X, User } from 'lucide-react'
import { AppContext } from '../App.jsx'

const STAGE_CHIP = {
  'Prospected':'#546266','Outreached':'#2F6F8F','Connected':'#645B8F',
  'Meeting Done':'#347F88','Site Audit':'#A96C1E','Proposal Sent':'#A96C1E',
  'Negotiation':'#A84638','Pilot':'#386F59','Customer':'#2E5B48','Closed Lost':'#A84638'
}

function fmtValue(v) {
  if (!v || isNaN(v)) return null
  const n = Number(v)
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)} Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`
  return `₹${n.toLocaleString('en-IN')}`
}

export default function GlobalSearch({ onClose }) {
  const { leads, openLead } = useContext(AppContext)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const results = query.trim().length < 2 ? [] : leads.filter(l => {
    const q = query.toLowerCase()
    return (
      l.company?.toLowerCase().includes(q) ||
      l.product?.toLowerCase().includes(q) ||
      l.tecProduct?.toLowerCase().includes(q) ||
      l.industry?.toLowerCase().includes(q) ||
      l.notes?.toLowerCase().includes(q) ||
      l.contacts?.some(c => c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q))
    )
  }).slice(0, 10)

  useEffect(() => { setActiveIdx(0) }, [query])

  function pick(lead) {
    openLead(lead.id)
    onClose()
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape') { onClose(); return }
    if (results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx(i => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault()
      pick(results[activeIdx])
    }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(16,44,48,0.45)', zIndex: 300 }} />
      <div role="dialog" aria-label="Global search" style={{
        position: 'fixed', top: '16%', left: '50%', transform: 'translateX(-50%)',
        width: 'calc(100% - 32px)', maxWidth: 560, zIndex: 301,
        background: 'var(--surface)', borderRadius: 8, overflow: 'hidden',
        border: '1px solid var(--border)',
        boxShadow: '0 24px 70px rgba(16,44,48,0.25)'
      }}>
        {/* Search input */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border)', gap: 10 }}>
          <Search size={17} color="var(--muted)" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search company, sub-segment, contact, email, notes..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: 'var(--ink)', background: 'transparent' }}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" style={{ background: 'none', border: 'none', color: 'var(--muted)', display: 'flex', padding: 2 }}>
              <X size={16} />
            </button>
          )}
          <kbd className="mono" style={{ fontSize: 11, color: 'var(--muted)', background: 'var(--canvas)', padding: '2px 6px', borderRadius: 4, border: '1px solid var(--border)' }}>ESC</kbd>
        </div>

        {/* Results */}
        {results.length > 0 && (
          <div style={{ maxHeight: 380, overflowY: 'auto' }}>
            {results.map((lead, i) => {
              const primary = lead.contacts?.find(c => c.isPrimary) || lead.contacts?.[0]
              const stageColor = STAGE_CHIP[lead.stage] || '#546266'
              const isActive = i === activeIdx
              return (
                <div
                  key={lead.id}
                  onClick={() => pick(lead)}
                  onMouseEnter={() => setActiveIdx(i)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '11px 16px', cursor: 'pointer',
                    borderBottom: i < results.length - 1 ? '1px solid var(--border)' : 'none',
                    background: isActive ? 'var(--teal-tint)' : 'transparent',
                    transition: 'background 0.1s'
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' }}>{lead.company}</span>
                      <span style={{ fontSize: 10.5, fontWeight: 600, color: stageColor, background: stageColor + '1A', padding: '1px 6px', borderRadius: 4 }}>{lead.stage}</span>
                      {lead.category && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{lead.category}</span>}
                    </div>
                    {primary && (
                      <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <User size={11} /> {primary.name}{primary.title ? ` · ${primary.title}` : ''}
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'right' }}>
                    <div>{lead.owner}</div>
                    {fmtValue(lead.dealValue) && <div className="tabular-nums" style={{ fontWeight: 600, color: 'var(--ink)', fontSize: 11.5 }}>
                      {fmtValue(lead.dealValue)}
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
