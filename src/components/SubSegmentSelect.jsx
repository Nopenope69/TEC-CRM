import { useState, useEffect } from 'react'
import { getSubSegmentsForCategory } from '../lib/subsegments.js'

const CUSTOM_SENTINEL = '__custom__'

export default function SubSegmentSelect({ category, value, onChange, style = {} }) {
  const options = getSubSegmentsForCategory(category)
  const trimmed = (value || '').trim()
  const isCustomValue = Boolean(trimmed) && !options.includes(trimmed)
  const [customMode, setCustomMode] = useState(isCustomValue)

  useEffect(() => {
    if (trimmed && !options.includes(trimmed)) {
      setCustomMode(true)
    } else if (!trimmed) {
      setCustomMode(false)
    }
  }, [category, trimmed])

  const selectVal = customMode ? CUSTOM_SENTINEL : (options.includes(trimmed) ? trimmed : '')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <select
        style={style}
        value={selectVal}
        onChange={e => {
          const v = e.target.value
          if (v === CUSTOM_SENTINEL) {
            setCustomMode(true)
            if (options.includes(trimmed)) onChange('')
          } else {
            setCustomMode(false)
            onChange(v)
          }
        }}
      >
        <option value="">Select sub-segment...</option>
        {options.map(opt => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
        <option value={CUSTOM_SENTINEL}>Other (custom)...</option>
      </select>
      {customMode && (
        <input
          type="text"
          style={style}
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          placeholder="Enter custom sub-segment..."
          autoFocus={!trimmed}
        />
      )}
    </div>
  )
}
