# Facebook auto-reply automation — setup

Goal: customer messages the Pet Care Vet Page → ORBIT office (not a human,
not Muse) replies automatically in Bangla via OpenRouter.

Already built: `api/fb-webhook.ts`
- `GET /api/fb-webhook` — Meta verification handshake + status check
- `POST /api/fb-webhook` — message event → AI reply → Graph API Send API
- Guardrails: no invented prices/stock/delivery charges, no diagnosis or
  prescription (sick pet → Dr. Datta / call 01334-926949), order intent →
  asks product + address + phone.

It sends nothing until the two env vars below exist. Founder does the Meta
steps once (his account, his clicks); secrets go only into Vercel env.

## Steps (founder, ~15 minutes)

1. Go to https://developers.facebook.com/apps → **Create App** →
   type **Business** → name `ORBIT AI OFFICE` → create.
2. In the app dashboard, **Add product → Messenger → Set up**.
3. Messenger → **Settings** → **Access Tokens** → connect the
   **Pet Care Vet** Page → generate the **Page access token**.
   (Long-lived Page token; treat it like a password.)
4. Vercel → project `office-` → Settings → Environment Variables, add:
   - `FB_PAGE_ACCESS_TOKEN` = the Page token from step 3
   - `FB_VERIFY_TOKEN` = any long random string you invent
   Then **redeploy** (env changes apply to new deployments only).
5. Back in Meta app → Messenger → Settings → **Webhooks → Add callback URL**:
   - Callback URL: `https://office-ecru-ten.vercel.app/api/fb-webhook`
   - Verify token: the same `FB_VERIFY_TOKEN` value
   - Verify and save (Meta calls the endpoint; it must answer the challenge).
6. Webhooks → subscribe the **Pet Care Vet** Page to the **`messages`** field.
7. Test: message the Page from another account. The office should reply in
   Bangla within seconds. Check Automations page → Facebook auto-reply shows
   Connected.

## Notes / limits

- Meta may require **App Review** (`pages_messaging`) before replying to
  people who are not app admins/testers. Until approved, replies work for
  admin/tester accounts. Submit for review with a screencast of the flow.
- Replies use the standard 24-hour messaging window (`messaging_type:
  RESPONSE`) — we only answer people who messaged us first.
- The old Meta Business Agent AI chat on the Page was turned OFF by the
  founder's order; this webhook is the replacement, owned by the office.
- Never paste the Page token in chat, code, or this public repo.
