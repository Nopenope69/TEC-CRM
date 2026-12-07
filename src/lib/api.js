export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message || `Request failed (${status})`)
    this.status = status
    this.data = data
  }
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, options)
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
