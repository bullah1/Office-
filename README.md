# ORBIT AI OFFICE — Phase 1 Frontend Foundation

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
src/
  lib/openrouter.ts   Browser client for /api/chat (never sees the key)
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

## Phase 1 boundaries

- Company data is structured mock data; only the Meeting Room chat can call a
  real provider (OpenRouter), and only when the server key is configured.
- Model tiers ("Orbit Pro" etc.) in API Usage remain illustrative placeholders.
- Not deployed — awaiting founder approval.
