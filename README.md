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
src/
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

## Phase 1 boundaries

- No external APIs, no real credentials, no backend. All data is structured mock data.
- Model tiers ("Orbit Pro" etc.) are placeholders for real providers in Phase 2.
- Not deployed — awaiting founder approval.
