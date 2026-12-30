# ORBIT AI OFFICE — Phase 2 (database, agent harness, integrations)

AI-powered Virtual Company Operating System: a human founder manages multiple AI employees
across departments, tasks, meetings, reports and API spend.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build (tsc + vite)
npm run preview  # serve the production build
```

## Architecture

```
api/
  chat.ts             OpenRouter serverless proxy (key stays server-side)
  agent.ts            Agent harness: one AI employee works one task, returns
                      plan + deliverable draft + approval flag
  meta.ts             Meta Ads read-only insights (token stays server-side)
  shopify.ts          Shopify store summary + product SEO audit, read-first
                      (Dev Dashboard client credentials exchanged server-side
                      for a short-lived token; no mutations)
  _shared.ts          Shared server helpers (same-origin, caps, OpenRouter)
supabase/
  schema.sql          Idempotent DB schema + RLS + seed (run in SQL Editor)
src/
  lib/openrouter.ts   Browser client for /api/chat (never sees the key)
  lib/agent.ts        Browser client for /api/agent
  lib/meta.ts         Browser client for /api/meta
  lib/shopify.ts      Browser client for /api/shopify
  lib/supabase.ts     Dependency-free Supabase REST client (auth + data)
  data/mock.ts        Typed domain model + structured mock data (single source of truth)
  components/ui.tsx   Design-system primitives: Avatar, pills, Progress, Card, charts (SVG)
  pages/              One component per page — Overview, Office (isometric Virtual Office
                      floor), Employees, Departments, Tasks, Meeting, Activity, Reports,
                      ApiUsage, Settings
  App.tsx             Shell: sidebar navigation, topbar global search, notifications,
                      employee profile drawer, toast system, shared state
  styles.css          Design tokens + component styles (no CSS framework)
```

The Virtual Office page (`#office`) renders the whole company as an isometric floor —
Founder Desk, six department rooms, Meeting Room, Lounge and Kitchen among trees —
placing every employee by live status (meeting → Meeting Room, paused → Lounge,
otherwise their department desk). Clicking a person opens their profile drawer.
The floor is alive: a few employees periodically walk to the kitchen, lounge or
meeting door and back (hover/focus freezes a walker so they stay clickable),
others type, nod, sway or rest by status, trees sway, daylight drifts and the
meeting screen chart animates. Zoom in/out/fit controls and an animation
on/off toggle (persisted, respects `prefers-reduced-motion`) sit in the legend.

State lives in `App` (employees, tasks) and flows down as props, so a status change on the
board updates the overview counts, sidebar badges and profile drawer instantly. Settings
persist to `localStorage`. Reports export a real CSV.

**Demo mode vs live mode:** with no env vars set, everything runs on mock data
exactly as Phase 1. When `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are set,
a founder login screen appears; after sign-in, employees/tasks load from
Supabase and every change (task status, new task, hire, pause/resume, agent
run) persists, with an activity-log entry. DB failures fall back to demo data
with an honest toast.

## OpenRouter connection

The Meeting Room chat can reply through [OpenRouter](https://openrouter.ai),
proxied by `api/chat.ts` so the API key never reaches the browser.

Setup (founder only):

1. At openrouter.ai/keys create a **separate** key named `orbit-office` with a
   credit limit.
2. Add `OPENROUTER_API_KEY` in Vercel → Project → Settings → Environment
   Variables. For local dev, copy `.env.example` to `.env.local` (gitignored)
   and run a local server such as `vercel dev` — plain `vite` / the static
   preview has no server function, so the UI honestly shows "not configured".
3. Redeploy after saving the variable — Vercel only applies new environment
   variables to new deployments. Then use Settings → "Test connection".
4. Never paste the key in chat, code or this repo.

Security + cost rules built in:

- Default model is `openrouter/free` (Free Models Router): only free models,
  no credits spent, safe with a $0 balance. Free models have rate limits, so
  occasional 429s are expected; the UI falls back to a labelled demo reply.
- The client cannot choose the model; only the server env
  `OPENROUTER_MODEL` can override it.
- Requests are same-origin, message count/length capped, roles allowlisted,
  and neither the key nor message content is logged.
- Settings → "OpenRouter connection" shows live status and a test button.

## Supabase setup (database + founder login)

1. Create a project at supabase.com. Note the Project URL and anon/public key
   (Project Settings → API).
2. SQL Editor → paste `supabase/schema.sql` → Run. Idempotent; seeds the
   6 departments, 12 employees and starter tasks. RLS: authenticated founder
   = full access, anon = none.
3. Authentication → Providers → Email: **disable public sign-ups**.
4. Authentication → Users → Add user: create only the founder account.
5. Vercel → Environment Variables: add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (anon key is public-safe only because of RLS;
   never use the service_role key), then **redeploy**.

## Agent harness

Open any task → **Run with AI employee**. The assignee works the task via
`api/agent.ts` and returns a plan, a deliverable draft, risks, and an
approval flag (spend / external send / legal). The task moves to Review;
with Supabase connected the run (and any pending approval) is recorded.
The agent never spends money or sends anything externally.

## Meta Ads (read-only)

1. Link your Facebook account in Meta Business; Page + Ad Account in one
   business, you as Admin.
2. Business Settings → System Users: create a system user, assign the ad
   account, generate a token with **ads_read only**.
3. Vercel server env: `META_ACCESS_TOKEN` + `META_AD_ACCOUNT_ID`
   (numeric id, no `act_` prefix), then redeploy.
4. Settings → Integrations shows status and last-7-days insights.
   Read-only: no ad creation or spending. Future writes need explicit
   founder approval first.

## Shopify (store + product SEO, read-first)

1. Create the app in the Shopify **Dev Dashboard** (e.g. `orbit-office`)
   with scopes **read_products, write_products, read_orders, read_inventory,
   read_locations**, and install it on the store. Dev Dashboard apps have no
   static `shpat_` token.
2. Vercel server env: `SHOPIFY_STORE_DOMAIN` (e.g.
   `your-store.myshopify.com`) + `SHOPIFY_CLIENT_ID` +
   `SHOPIFY_CLIENT_SECRET`, then redeploy. The server exchanges the client
   credentials (`grant_type=client_credentials`) for a short-lived access
   token and caches it in memory until near expiry; secrets/tokens are never
   returned to the browser or logged. Never paste them in chat or the repo.
   (`SHOPIFY_ADMIN_TOKEN` remains an optional legacy fallback for old
   custom-app static tokens.)
4. Settings → Integrations → Shopify → **Run SEO audit**: shop summary plus
   counts for missing SEO title/meta description, missing/short description,
   zero-inventory-but-active, missing image and duplicate titles (up to 250
   products per run). Read-only: this phase performs no mutations. Fixes are
   proposed in batches and applied only after explicit founder approval,
   with before/after counts.

## Environment variables

See `.env.example` for the full list. Server-only secrets
(`OPENROUTER_API_KEY`, `META_ACCESS_TOKEN`, `SHOPIFY_CLIENT_SECRET`, `SHOPIFY_ADMIN_TOKEN`) must never get a `VITE_` prefix,
never be committed, and never be pasted in chat. Env changes in Vercel only
apply after a redeploy.

## Boundaries

- Model tiers ("Orbit Pro" etc.) in API Usage remain illustrative placeholders.
- n8n/automation connectors are intentionally not included yet.
- Push/deploy only with founder approval.
