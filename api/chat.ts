// ORBIT AI OFFICE — OpenRouter serverless proxy (Vercel-style function).
//
// Security rules:
// - The API key lives ONLY in the server environment (OPENROUTER_API_KEY).
//   It is never sent to the browser, never logged, and never in the repo.
// - The client cannot choose the model. The server always uses
//   OPENROUTER_MODEL, defaulting to "openrouter/free" (Free Models Router),
//   which only routes to free models and spends no credits — safe at $0.
// - Message count/length are capped and roles are allowlisted.

declare const process: { env: Record<string, string | undefined> }

export const config = { maxDuration: 60 }

interface ApiRequest {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}
interface ApiResponse {
  status: (code: number) => ApiResponse
  json: (body: unknown) => void
  setHeader: (name: string, value: string) => void
}

type Role = 'system' | 'user' | 'assistant'
interface ChatMessage { role: Role; content: string }

const UPSTREAM = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_MODEL = 'openrouter/free'
const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 4000
const MAX_TOTAL_CHARS = 12000
const ROLES: Role[] = ['system', 'user', 'assistant']

const model = () => (process.env.OPENROUTER_MODEL || '').trim() || DEFAULT_MODEL
const apiKey = () => (process.env.OPENROUTER_API_KEY || '').trim()

function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()]
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
}

/** Reject cross-site callers as far as headers allow (same-origin only). */
function isCrossSite(req: ApiRequest): boolean {
  if (header(req, 'sec-fetch-site') === 'cross-site') return true
  const origin = header(req, 'origin')
  const host = header(req, 'host')
  if (!origin || !host) return false
  try { return new URL(origin).host !== host } catch { return true }
}

function validate(body: unknown): { messages: ChatMessage[] } | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Request body must be a JSON object.' }
  const { messages, employee } = body as { messages?: unknown; employee?: unknown }
  if (employee !== undefined && (typeof employee !== 'string' || employee.length > 80)) {
    return { error: 'Invalid employee field.' }
  }
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return { error: `messages must be an array of 1–${MAX_MESSAGES} items.` }
  }
  let total = 0
  const clean: ChatMessage[] = []
  for (const m of messages) {
    if (!m || typeof m !== 'object') return { error: 'Each message must be an object.' }
    const { role, content } = m as { role?: unknown; content?: unknown }
    if (typeof role !== 'string' || !ROLES.includes(role as Role)) {
      return { error: 'Message role must be system, user or assistant.' }
    }
    if (typeof content !== 'string' || content.trim().length === 0 || content.length > MAX_MESSAGE_CHARS) {
      return { error: `Each message must be 1–${MAX_MESSAGE_CHARS} characters.` }
    }
    total += content.length
    if (total > MAX_TOTAL_CHARS) return { error: `Conversation is too long (max ${MAX_TOTAL_CHARS} characters).` }
    clean.push({ role: role as Role, content })
  }
  if (!clean.some(m => m.role === 'user')) return { error: 'At least one user message is required.' }
  return { messages: clean }
}

const UPSTREAM_ERRORS: Record<number, { code: string; error: string }> = {
  401: { code: 'invalid_key', error: 'OpenRouter rejected the API key. Check OPENROUTER_API_KEY in the server environment.' },
  402: { code: 'insufficient_credits', error: 'OpenRouter says this key has no credits for the configured model. Keep OPENROUTER_MODEL=openrouter/free for free models.' },
  429: { code: 'rate_limited', error: 'OpenRouter free-model rate limit reached. Wait a moment and try again.' },
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (isCrossSite(req)) {
    res.status(403).json({ error: 'Cross-site requests are not allowed.', code: 'forbidden' })
    return
  }

  if (req.method === 'GET') {
    // Health/status only — never reveals whether a key value exists beyond a boolean.
    res.status(200).json({ configured: apiKey().length > 0, model: model(), provider: 'openrouter' })
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.', code: 'method_not_allowed' })
    return
  }

  let body: unknown = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch {
      res.status(400).json({ error: 'Request body is not valid JSON.', code: 'bad_request' })
      return
    }
  }
  const checked = validate(body)
  if ('error' in checked) {
    res.status(400).json({ error: checked.error, code: 'bad_request' })
    return
  }

  const key = apiKey()
  if (!key) {
    res.status(503).json({
      error: 'OpenRouter is not configured yet. Add OPENROUTER_API_KEY to the server environment (Vercel Environment Variables, or .env.local for local dev).',
      code: 'not_configured',
    })
    return
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45_000)
  try {
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-OpenRouter-Title': 'ORBIT AI OFFICE',
      },
      body: JSON.stringify({
        model: model(), // server-chosen only; client model input is ignored
        messages: checked.messages,
        max_tokens: 600,
        temperature: 0.7,
      }),
    })
    const data = (await upstream.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[]
      model?: unknown
      usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown }
      error?: { message?: unknown }
    } | null

    if (!upstream.ok) {
      const mapped = UPSTREAM_ERRORS[upstream.status]
      res.status(mapped ? upstream.status : 502).json(mapped ?? {
        error: 'OpenRouter returned an unexpected error. Please try again.',
        code: 'upstream_error',
      })
      return
    }
    const reply = data?.choices?.[0]?.message?.content
    if (typeof reply !== 'string' || reply.trim().length === 0) {
      res.status(502).json({ error: 'OpenRouter returned an empty reply. Please try again.', code: 'empty_reply' })
      return
    }
    const usage = data?.usage
      ? {
          prompt_tokens: typeof data.usage.prompt_tokens === 'number' ? data.usage.prompt_tokens : undefined,
          completion_tokens: typeof data.usage.completion_tokens === 'number' ? data.usage.completion_tokens : undefined,
          total_tokens: typeof data.usage.total_tokens === 'number' ? data.usage.total_tokens : undefined,
        }
      : undefined
    res.status(200).json({
      reply: reply.trim(),
      model: typeof data?.model === 'string' ? data.model : model(),
      ...(usage ? { usage } : {}),
    })
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    res.status(aborted ? 504 : 502).json({
      error: aborted ? 'OpenRouter took too long to reply. Please try again.' : 'Could not reach OpenRouter. Please try again.',
      code: aborted ? 'timeout' : 'network_error',
    })
  } finally {
    clearTimeout(timer)
  }
}
