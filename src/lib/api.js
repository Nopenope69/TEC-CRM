export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message || `Request failed (${status})`)
    this.status = status
    this.data = data
  }
}

export async function apiFetch(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000
  const controller = typeof AbortController !== 'undefined' && !options.signal ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  const fetchOpts = { ...options }
  delete fetchOpts.timeoutMs
  if (controller) fetchOpts.signal = controller.signal

  let res
  try {
    res = await fetch(url, fetchOpts)
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(408, 'Request timed out — please try again')
    }
    throw err
  } finally {
    if (timer) clearTimeout(timer)
  }

  const isJson = res.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await res.json().catch(() => null) : null

  if (!res.ok) {
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('tec:unauthorized'))
    }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data)
  }
  return data
}
