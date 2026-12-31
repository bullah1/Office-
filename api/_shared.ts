// Shared helpers for ORBIT serverless functions (api/*.ts).
// Underscore-prefixed files are not exposed as routes by Vercel.

declare const process: { env: Record<string, string | undefined> }

export interface ApiRequest {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}
export interface ApiResponse {
  status: (code: number) => ApiResponse
  json: (body: unknown) => void
  setHeader: (name: string, value: string) => void
}

export const env = (name: string): string => (process.env[name] || '').trim()

function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()]
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
}

/** Reject cross-site callers as far as headers allow (same-origin only). */
export function isCrossSite(req: ApiRequest): boolean {
  if (header(req, 'sec-fetch-site') === 'cross-site') return true
  const origin = header(req, 'origin')
  const host = header(req, 'host')
  if (!origin || !host) return false
  try { return new URL(origin).host !== host } catch { return true }
}

export function parseBody(req: ApiRequest): { body: Record<string, unknown> } | { error: string } {
  let body: unknown = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { return { error: 'Request body is not valid JSON.' } }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' }
  }
  return { body: body as Record<string, unknown> }
}

export function cleanString(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s.length > 0 && s.length <= max ? s : null
}

export const openRouterModel = (): string => env('OPENROUTER_MODEL') || 'openrouter/free'
export const openRouterKey = (): string => env('OPENROUTER_API_KEY')

export interface OpenRouterReply {
  ok: boolean
  status: number
  reply?: string
  model?: string
  usage?: Record<string, number>
  code?: string
  error?: string
}

const UPSTREAM_ERRORS: Record<number, { code: string; error: string }> = {
  401: { code: 'invalid_key', error: 'OpenRouter rejected the API key. Check OPENROUTER_API_KEY in the server environment.' },
  402: { code: 'insufficient_credits', error: 'OpenRouter says this key has no credits for the configured model. Keep OPENROUTER_MODEL=openrouter/free for free models.' },
  429: { code: 'rate_limited', error: 'OpenRouter free-model rate limit reached. Wait a moment and try again.' },
}

/** One OpenRouter completion. Model is server-chosen; key never leaves the server. */
export async function openRouterComplete(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  maxTokens: number,
  timeoutMs = 55_000,
): Promise<OpenRouterReply> {
  const key = openRouterKey()
  if (!key) {
    return {
      ok: false, status: 503, code: 'not_configured',
      error: 'OpenRouter is not configured yet. Add OPENROUTER_API_KEY to the server environment (Vercel Environment Variables) and redeploy.',
    }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-OpenRouter-Title': 'ORBIT AI OFFICE',
      },
      body: JSON.stringify({ model: openRouterModel(), messages, max_tokens: maxTokens, temperature: 0.6 }),
    })
    const data = (await upstream.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[]
      model?: unknown
      usage?: Record<string, unknown>
    } | null
    if (!upstream.ok) {
      const mapped = UPSTREAM_ERRORS[upstream.status]
      return mapped
        ? { ok: false, status: upstream.status, ...mapped }
        : { ok: false, status: 502, code: 'upstream_error', error: 'OpenRouter returned an unexpected error. Please try again.' }
    }
    const reply = data?.choices?.[0]?.message?.content
    if (typeof reply !== 'string' || reply.trim().length === 0) {
      return { ok: false, status: 502, code: 'empty_reply', error: 'OpenRouter returned an empty reply. Please try again.' }
    }
    const usage: Record<string, number> = {}
    if (data?.usage) {
      for (const k of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
        if (typeof data.usage[k] === 'number') usage[k] = data.usage[k] as number
      }
    }
    return {
      ok: true, status: 200, reply: reply.trim(),
      model: typeof data?.model === 'string' ? data.model : openRouterModel(),
      ...(Object.keys(usage).length ? { usage } : {}),
    }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return {
      ok: false, status: aborted ? 504 : 502,
      code: aborted ? 'timeout' : 'network_error',
      error: aborted ? 'OpenRouter took too long to reply. Please try again.' : 'Could not reach OpenRouter. Please try again.',
    }
  } finally {
    clearTimeout(timer)
  }
}
