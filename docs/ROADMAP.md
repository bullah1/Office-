# ORBIT AI OFFICE — Business Roadmap (founder-clarified 2026-12-30)

ORBIT is the operating system for the founder's real businesses (starting with
Pet Care Vet), not a generic demo. AI employees do recurring business work;
the founder assigns, approves and reads reports.

## Workstreams

1. **Meta Ads analysis (automatic)**
   - Connect Meta ad account read-only first (Meta Business link is the blocker).
   - Daily/weekly automatic analysis: spend, CTR, CPC, cost per result,
     best/worst campaigns, recommendations. Budget/spend changes only after
     founder approval.

2. **Shopify store operations + product SEO**
   - Connect Shopify (Dev Dashboard app, client credentials server-side only;
     app installed on Pet Care Vet 2026-12-30, SEO audit endpoint live).
   - Audit all products: SEO title/meta, description quality, missing fields,
     duplicate listings, zero-stock-but-active products.
   - AI proposes SEO fixes in batches; founder approves; then applied to store.
     Never bulk-edit the live store without approval + before/after counts.

3. **Stock / inventory intelligence**
   - Combine Shopify inventory + CRM/POS sales velocity.
   - Reports: fast-selling products, slow/dead stock, low-stock alerts,
     what to restock and how much for the next 7 days (forecast from recent
     sales quantity, seasonality noted as estimate).

4. **CRM/POS sales intelligence**
   - Connect the existing CRM/POS (API or scheduled export — to confirm).
   - Which products are selling/short, last-7/30-day quantities, next-7-day
     required quantity per product.

5. **Customer due collection via WhatsApp**
   - Due list from CRM/POS. WhatsApp Business (Meta Cloud API) template
     messages, polite Bangla reminder with amount + payment options.
   - Founder approves the batch (or rules: amount/age thresholds) before any
     send; opt-out respected; every send logged. No spam, no personal-number
     automation hacks.

6. **Courier integration + COD reconciliation**
   - Connect courier(s) by API where available (provider to confirm:
     Pathao / Steadfast / RedX / other); browser RPA only as last resort.
   - Live parcel list: booked, in transit, delivered, returned, and
     customers not answering phone (unreachable list → WhatsApp/call task).
   - Accounts check: COD collected vs courier payout, delivery/return
     charges, pending settlements — mismatch report for founder approval.

## Cost principle (founder: run at ~zero taka)

- Agent harness is OUR code in this repo — no harness subscription.
- Brain: OpenRouter free models ($0, rate-limited). Paid model only if
  founder later chooses quality/speed.
- Hosting/DB: Vercel + Supabase free tiers at current scale.
- Possible real costs later: WhatsApp Business conversation fees, domain,
  exceeding free tiers, Shopify/Meta ad spend (business costs, not ORBIT).
- Prefer official APIs over RPA; RPA is fragile and only a fallback.

## Platform order

1. OpenRouter key live (agent brain) — re-check pending.
2. Supabase (database + founder login) — Phase 2 code built locally.
3. Push/deploy Phase 2 with founder approval.
4. Connectors in order: Meta Ads (read-only) → Shopify (read, then approved
   writes) → CRM/POS (read) → WhatsApp Business (approved sends).
5. Scheduled automation (cron/n8n) only after each workflow works manually
   with approval gates: daily Meta analysis, weekly SEO batch, weekly stock
   forecast, due reminders.

## Guardrails

- Secrets only in Vercel/Supabase server env; never in chat, browser or repo.
- Read-only first for every integration; writes/sends/spend need approval.
- Real customer/due/sales data never published; demo data in public places.
- Before/after counts on every bulk change so nothing is silently lost.
