import { useState, useEffect, useContext } from 'react'
import { AppContext } from '../App.jsx'
import { apiFetch } from '../lib/api.js'
import { getSubSegmentsForCategory, getProductsForCategory } from '../lib/subsegments.js'

const CUSTOM_SENTINEL = '__add_new__'

/**
 * Reusable creatable dropdown backed by MongoDB settings catalog.
 * catalog: 'subSegmentsByCategory' | 'productsByCategory'
 */
export default function CreatableCatalogSelect({
  catalog,
  category,
  value,
  onChange,
  placeholder = 'Select...',
  addPlaceholder = 'Type new option...',
  style = {},
}) {
  const { settings, setSettings, showToast } = useContext(AppContext)

  const options = catalog === 'productsByCategory'
    ? getProductsForCategory(category, settings)
    : getSubSegmentsForCategory(category, settings)

  const trimmed = (value || '').trim()
  const isUnknownValue = Boolean(trimmed) && !options.includes(trimmed)
  const [adding, setAdding] = useState(isUnknownValue)
  const [draft, setDraft] = useState(isUnknownValue ? trimmed : '')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (trimmed && !options.includes(trimmed)) {
      setAdding(true)
      setDraft(trimmed)
    } else if (!trimmed) {
      setAdding(false)
      setDraft('')
    }
  }, [category, trimmed, options.join('|')])

  const selectVal = adding ? CUSTOM_SENTINEL : (options.includes(trimmed) ? trimmed : '')

  async function saveNewOption() {
    const clean = draft.trim()
    if (!clean) return
    onChange(clean)
    setAdding(false)
    if (!category) return
    if (options.some(o => o.toLowerCase() === clean.toLowerCase())) return

    // Optimistically add to AppContext settings so every dropdown updates immediately
    if (setSettings && settings) {
      const nextMap = { ...(settings[catalog] || {}) }
      const list = Array.isArray(nextMap[category]) ? [...nextMap[category]] : [...options]
      if (!list.some(o => o.toLowerCase() === clean.toLowerCase())) list.push(clean)
      nextMap[category] = list
      setSettings({ ...settings, [catalog]: nextMap })
    }

    setSaving(true)
    try {
      const updated = await apiFetch('/api/settings/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ catalog, category, value: clean }),
      })
      if (setSettings && updated) setSettings(updated)
      if (showToast) showToast(`Added "${clean}" to ${category}`)
    } catch (err) {
      if (showToast) showToast(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <select
        style={style}
        value={selectVal}
        onChange={e => {
          const v = e.target.value
          if (v === CUSTOM_SENTINEL) {
            setAdding(true)
            setDraft(options.includes(trimmed) ? '' : trimmed)
            if (options.includes(trimmed)) onChange('')
          } else {
            setAdding(false)
            setDraft('')
            onChange(v)
          }
        }}
      >
        <option value="">{placeholder}</option>
        {options.map(opt => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
        <option value={CUSTOM_SENTINEL}>+ Add custom...</option>
      </select>
      {adding && (
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            style={{ ...style, flex: 1 }}
            value={draft}
            onChange={e => {
              setDraft(e.target.value)
              onChange(e.target.value)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                saveNewOption()
              }
            }}
            placeholder={addPlaceholder}
            autoFocus={!trimmed}
          />
          <button
            type="button"
            disabled={!draft.trim() || saving}
            onClick={saveNewOption}
            style={{
              padding: '6px 10px',
              borderRadius: 6,
              border: '1px solid var(--tec-teal)',
              background: 'var(--teal-tint)',
              color: 'var(--tec-teal)',
              fontSize: 12,
              fontWeight: 600,
              cursor: !draft.trim() || saving ? 'not-allowed' : 'pointer',
              opacity: !draft.trim() || saving ? 0.55 : 1,
              whiteSpace: 'nowrap',
            }}
            title="Save this option permanently for the whole team"
          >
            {saving ? '...' : '+ Add'}
          </button>
        </div>
      )}
    </div>
  )
}
