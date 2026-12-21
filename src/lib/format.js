// wa.me needs a full international number. Indian numbers are usually typed as 10
// digits (or with a leading 0), so those default to +91.
export function waLink(raw, text = '') {
  let d = String(raw || '').replace(/\D/g, '')
  if (!d) return null
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 10) d = '91' + d
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

// Normalize external URLs to http(s):// and reject dangerous schemes like javascript:
export function safeUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return null
  if (/^javascript:/i.test(s) || /^data:/i.test(s) || /^vbscript:/i.test(s)) return null
  if (/^https?:\/\//i.test(s)) return s
  return `https://${s}`
}
