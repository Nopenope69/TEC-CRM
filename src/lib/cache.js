const CACHE_KEY = 'tec_crm_boot_v1'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

export function readBootCache() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.savedAt && Date.now() - parsed.savedAt > MAX_AGE_MS) {
      window.localStorage.removeItem(CACHE_KEY)
      return null
    }
    if (!parsed.settings || !Array.isArray(parsed.leads)) return null
    return parsed
  } catch {
    return null
  }
}

export function writeBootCache({ owner, user, settings, leads }) {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !settings) return
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({
      owner: owner || null,
      user: user || null,
      settings,
      leads: Array.isArray(leads) ? leads : [],
      savedAt: Date.now(),
    }))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearBootCache() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.removeItem(CACHE_KEY)
  } catch {
    // Ignore
  }
}
