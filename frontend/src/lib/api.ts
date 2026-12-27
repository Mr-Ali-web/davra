const TOKEN_KEY = 'davra_token'

export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

let memoryToken: string | null = null
try {
  memoryToken = localStorage.getItem(TOKEN_KEY)
} catch {
  memoryToken = null
}

export class ApiError extends Error {
  status: number
  code: string
  attemptId?: number
  extra: Record<string, unknown>

  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.extra = extra
    const attemptId = extra.attempt_id
    if (typeof attemptId === 'number') this.attemptId = attemptId
  }
}

export function getToken(): string | null {
  return memoryToken
}

export function setToken(token: string | null): void {
  memoryToken = token
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage can be unavailable inside embedded webviews */
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  auth?: boolean
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = options
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth && memoryToken) headers.Authorization = `Bearer ${memoryToken}`

  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'network', "Internet aloqasi yo'q. Qayta urinib ko'ring.")
  }

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const detailRaw = (data as { detail?: unknown } | null)?.detail
    const detail =
      detailRaw && typeof detailRaw === 'object' ? (detailRaw as Record<string, unknown>) : {}
    const code = typeof detail.code === 'string' ? detail.code : 'http_error'
    const message =
      typeof detail.message === 'string' ? detail.message : `Xatolik yuz berdi (${response.status})`
    throw new ApiError(response.status, code, message, detail)
  }
  return data as T
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return "Noma'lum xatolik yuz berdi."
}
