// Facebook Page auto-reply webhook (Messenger Platform).
// Flow: customer messages Page -> Meta POSTs here -> OpenRouter writes a
// Bangla reply -> sent back via Graph API Send API. No human in the loop.
//
// Setup (docs/FACEBOOK-AUTOMATION.md): Meta app + Messenger product, webhook
// callback URL https://office-ecru-ten.vercel.app/api/fb-webhook, verify
// token = FB_VERIFY_TOKEN env, subscribe Page to `messages`, Page access
// token in FB_PAGE_ACCESS_TOKEN env. Until those env vars exist this
// endpoint honestly reports not-connected and sends nothing.
//
// Guardrails: never replies to its own echoes; medical/diagnosis questions
// get a "doctor will reply / call us" answer, never a diagnosis; prices are
// never invented — customer is pointed to the website/phone.

import { env, openRouterComplete, parseBody, type ApiRequest, type ApiResponse } from './_shared.js'

export const config = { maxDuration: 60 }

interface FbRequest extends ApiRequest { url?: string }

const connected = (): boolean =>
  env('FB_PAGE_ACCESS_TOKEN').length > 0 && env('FB_VERIFY_TOKEN').length > 0

async function sendReply(recipientId: string, text: string): Promise<boolean> {
  try {
    const res = await fetch('https://graph.facebook.com/v21.0/me/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env('FB_PAGE_ACCESS_TOKEN')}`,
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        messaging_type: 'RESPONSE',
        message: { text: text.slice(0, 1900) },
      }),
    })
    return res.ok
  } catch { return false }
}

const REPLY_SYSTEM =
  'You reply to Facebook Page messages for Pet Care Vet, a pet shop and vet clinic in Faridpur, Bangladesh ' +
  '(Shop No 24, 1st Floor, Hafez Building, Mujib Sharak, Niltuli, Faridpur; phone/WhatsApp 01334-926949; website petcarevet.com.bd; ' +
  'doctor Dr. Barun Kumar Datta; cash on delivery nationwide). Reply in the same language style as the customer (Bangla or Banglish), ' +
  'short, warm, helpful, max 4 lines. NEVER invent prices, stock or delivery charges — say the team will confirm, or point to ' +
  'petcarevet.com.bd / 01334-926949. NEVER diagnose or prescribe medicine — for sick pets say Dr. Datta will advise and ask them to ' +
  'call or visit. If they want to order, ask for product name, address and phone number.'

interface MessagingEvent {
  sender?: { id?: unknown }
  message?: { text?: unknown; is_echo?: unknown }
}

export default async function handler(req: FbRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')

  // Webhook verification handshake from Meta.
  if (req.method === 'GET') {
    const url = new URL(req.url ?? '/', 'https://office-ecru-ten.vercel.app')
    const mode = url.searchParams.get('hub.mode')
    const token = url.searchParams.get('hub.verify_token')
    const challenge = url.searchParams.get('hub.challenge')
    if (mode === 'subscribe' && challenge && env('FB_VERIFY_TOKEN') && token === env('FB_VERIFY_TOKEN')) {
      res.status(200).json(Number(challenge) || challenge)
      return
    }
    if (!mode) {
      // Plain status check (Settings/Automations page + manual verify).
      res.status(200).json({
        ok: true, provider: 'facebook-webhook', configured: connected(),
        callbackUrl: 'https://office-ecru-ten.vercel.app/api/fb-webhook',
      })
      return
    }
    res.status(403).json({ ok: false, error: 'Verify token mismatch.' })
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' })
    return
  }
  // Always 200 to Meta quickly for well-formed events, even when we cannot
  // reply — otherwise Meta retries and eventually disables the webhook.
  const parsed = parseBody(req)
  if ('error' in parsed) {
    res.status(200).json({ ok: false, error: 'Ignored malformed event.' })
    return
  }
  if (!connected()) {
    res.status(200).json({ ok: false, configured: false, error: 'FB env vars not set; nothing sent.' })
    return
  }

  const entries = Array.isArray(parsed.body.entry) ? parsed.body.entry : []
  let replied = 0
  for (const entry of entries) {
    const events = (entry as { messaging?: unknown })?.messaging
    if (!Array.isArray(events)) continue
    for (const raw of events as MessagingEvent[]) {
      const senderId = typeof raw.sender?.id === 'string' ? raw.sender.id : null
      const text = typeof raw.message?.text === 'string' ? raw.message.text.trim() : ''
      if (!senderId || !text || raw.message?.is_echo === true) continue
      const ai = await openRouterComplete(
        [{ role: 'system', content: REPLY_SYSTEM }, { role: 'user', content: text.slice(0, 1000) }],
        300,
      )
      const reply = ai.ok && ai.reply
        ? ai.reply
        : 'আসসালামু আলাইকুম, Pet Care Vet-এ message করার জন্য ধন্যবাদ। আমাদের team শীঘ্রই reply দেবে। জরুরি হলে call করুন: 01334-926949'
      if (await sendReply(senderId, reply)) replied++
    }
  }
  res.status(200).json({ ok: true, replied })
}
