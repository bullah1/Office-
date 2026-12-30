// Frontend client for the ORBIT OpenRouter proxy (/api/chat).
// The browser never sees the API key — it only talks to our own server function.

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export type OpenRouterState = 'connected' | 'not-configured' | 'unavailable'
export interface OpenRouterStatus { state: OpenRouterState; model?: string }

export interface ChatResult {
  ok: boolean
  reply?: string
  model?: string
  error?: string
  code?: string
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; data: unknown } | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, headers: { 'Content-Type': 'application/json' } })
    const data = await res.json().catch(() => null)
    if (data === null || typeof data !== 'object') return null
    return { status: res.status, data }
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

/** Is the server function reachable, and is a key configured on the server? */
export async function getOpenRouterStatus(): Promise<OpenRouterStatus> {
  const res = await fetchJson('/api/chat', { method: 'GET' }, 8000)
  if (!res || res.status !== 200) return { state: 'unavailable' }
  const d = res.data as { configured?: unknown; model?: unknown }
  if (typeof d.configured !== 'boolean') return { state: 'unavailable' }
  return {
    state: d.configured ? 'connected' : 'not-configured',
    model: typeof d.model === 'string' ? d.model : undefined,
  }
}

/** Send a conversation through the proxy. Model is chosen server-side only. */
export async function sendOpenRouterChat(messages: ChatMessage[], employee?: string): Promise<ChatResult> {
  const res = await fetchJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ messages, ...(employee ? { employee } : {}) }),
  }, 55_000)
  if (!res) return { ok: false, code: 'unavailable', error: 'The chat server function is unavailable (local preview or network error).' }
  const d = res.data as { reply?: unknown; model?: unknown; error?: unknown; code?: unknown }
  if (res.status === 200 && typeof d.reply === 'string') {
    return { ok: true, reply: d.reply, model: typeof d.model === 'string' ? d.model : undefined }
  }
  return {
    ok: false,
    code: typeof d.code === 'string' ? d.code : 'error',
    error: typeof d.error === 'string' ? d.error : 'The AI reply failed. Please try again.',
  }
}
