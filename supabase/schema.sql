-- ============================================================================
-- ORBIT AI OFFICE — Phase 2 database schema (Supabase / PostgreSQL)
-- ============================================================================
-- HOW TO RUN (founder only):
--   1. Create a Supabase project (supabase.com) — note the Project URL and
--      the anon/public key from Project Settings → API.
--   2. Open SQL Editor, paste this whole file, click Run. It is idempotent:
--      running it again does not duplicate or destroy data.
--   3. Authentication → Providers → Email: DISABLE public sign-ups
--      ("Allow new users to sign up" = off). This is a single-founder system.
--   4. Authentication → Users → Add user: create ONLY the founder account
--      (email + strong password). That login is the ORBIT login screen.
--   5. In Vercel → Project → Settings → Environment Variables add:
--        VITE_SUPABASE_URL       = https://<project-ref>.supabase.co
--        VITE_SUPABASE_ANON_KEY  = <anon/public key>
--      The anon key is public-safe ONLY because Row Level Security below
--      gives anon no access at all. NEVER put the service_role key in
--      Vercel frontend env, the repo, or chat.
--   6. Redeploy. Without these two variables the site stays in Phase 1
--      demo mode (mock data, no login) — nothing breaks.
--
-- ID strategy: departments/employees/tasks use short text ids ('eng',
-- 'aria', 'ORB-241') so they match the frontend types in src/data/mock.ts
-- exactly. Log/run/approval/integration rows use UUIDs.
-- ============================================================================

create extension if not exists pgcrypto;

-- updated_at maintenance ------------------------------------------------------
create or replace function public.orbit_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Departments -----------------------------------------------------------------
create table if not exists public.departments (
  id         text primary key,
  name       text not null unique,
  lead       text not null default '',
  mission    text not null default '',
  color      text not null default '#1d4ed8',
  budget     numeric(12,2) not null default 0 check (budget >= 0),
  spent      numeric(12,2) not null default 0 check (spent >= 0),
  goal       text not null default '',
  goal_pct   int not null default 0 check (goal_pct between 0 and 100),
  kpi        text not null default '',
  kpi_value  text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- AI employees ----------------------------------------------------------------
create table if not exists public.employees (
  id            text primary key,
  name          text not null,
  role          text not null,
  department_id text not null references public.departments(id) on delete restrict,
  status        text not null default 'idle'
                check (status in ('working','meeting','idle','paused')),
  model         text not null default 'Orbit Pro',
  initials      text not null default 'AI',
  color         text not null default '#1d4ed8',
  load_pct      int not null default 0 check (load_pct between 0 and 100),
  quality       int not null default 100 check (quality between 0 and 100),
  done_week     int not null default 0 check (done_week >= 0),
  cost_week     numeric(12,2) not null default 0 check (cost_week >= 0),
  focus         text not null default '',
  skills        text[] not null default '{}',
  autonomy      text not null default 'Founder approval for all actions',
  joined_label  text not null default '',
  manager_name  text not null default 'Aria Vale',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists employees_department_idx on public.employees(department_id);
create index if not exists employees_status_idx on public.employees(status);

-- Tasks -----------------------------------------------------------------------
create table if not exists public.tasks (
  id            text primary key,
  title         text not null,
  department_id text references public.departments(id) on delete set null,
  assignee_id   text references public.employees(id) on delete set null,
  status        text not null default 'backlog'
                check (status in ('backlog','in-progress','review','done')),
  priority      text not null default 'medium'
                check (priority in ('critical','high','medium','low')),
  due_label     text not null default '',
  progress      int not null default 0 check (progress between 0 and 100),
  estimate      text not null default '—',
  tag           text not null default 'New',
  brief         text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists tasks_status_idx on public.tasks(status);
create index if not exists tasks_assignee_idx on public.tasks(assignee_id);
create index if not exists tasks_department_idx on public.tasks(department_id);

-- Activity log (audit trail; append-only from the app) -------------------------
create table if not exists public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  actor       text not null,
  action      text not null,
  target      text not null default '',
  kind        text not null default 'task'
              check (kind in ('task','meeting','approval','system','report')),
  dept_name   text not null default '',
  employee_id text references public.employees(id) on delete set null,
  task_id     text references public.tasks(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists activity_log_created_idx on public.activity_log(created_at desc);

-- Agent harness runs ----------------------------------------------------------
create table if not exists public.agent_runs (
  id              uuid primary key default gen_random_uuid(),
  task_id         text references public.tasks(id) on delete set null,
  employee_id     text references public.employees(id) on delete set null,
  status          text not null default 'running'
                  check (status in ('running','succeeded','failed')),
  model           text not null default '',
  output          text not null default '',
  needs_approval  boolean not null default false,
  approval_reason text not null default '',
  usage           jsonb not null default '{}'::jsonb,
  error           text not null default '',
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists agent_runs_task_idx on public.agent_runs(task_id);
create index if not exists agent_runs_created_idx on public.agent_runs(created_at desc);

-- Founder approvals -----------------------------------------------------------
create table if not exists public.approvals (
  id           uuid primary key default gen_random_uuid(),
  task_id      text references public.tasks(id) on delete set null,
  agent_run_id uuid references public.agent_runs(id) on delete set null,
  title        text not null,
  reason       text not null default '',
  status       text not null default 'pending'
               check (status in ('pending','approved','rejected')),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists approvals_status_idx on public.approvals(status);

-- External integrations (metadata ONLY — never store raw tokens here) ---------
-- Real secrets (Meta token, OpenRouter key) live in Vercel server env vars.
create table if not exists public.integrations (
  id           uuid primary key default gen_random_uuid(),
  provider     text not null,
  account_id   text not null default '',
  status       text not null default 'not_connected'
               check (status in ('not_connected','connected','error','disabled')),
  scopes       text[] not null default '{}',
  connected_at timestamptz,
  meta         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (provider, account_id)
);

-- updated_at triggers (idempotent) ---------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['departments','employees','tasks','activity_log','agent_runs','approvals','integrations']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I
         for each row execute function public.orbit_touch_updated_at()', t, t);
  end loop;
end;
$$;

-- Row Level Security: single-founder system ------------------------------------
-- Authenticated (the founder account you create manually) = full access.
-- Anon = NO policies, so no access at all, even with the public anon key.
-- IMPORTANT: also disable public sign-ups in Auth settings, otherwise a
-- stranger could register and become "authenticated".
do $$
declare t text;
begin
  foreach t in array array['departments','employees','tasks','activity_log','agent_runs','approvals','integrations']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists founder_full_access on public.%I', t);
    execute format(
      'create policy founder_full_access on public.%I
         for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

-- Seed data (matches src/data/mock.ts; safe to re-run) ------------------------
insert into public.departments (id,name,lead,mission,color,budget,spent,goal,goal_pct,kpi,kpi_value) values
  ('exec','Executive Office','Aria Vale','Strategy, priorities and founder briefings.','#1d4ed8',4200,2680,'Q1 operating plan approved',82,'Decision cycle','4.2 hrs'),
  ('eng','Engineering','Marcus Chen','Product builds, code review and releases.','#0f766e',9800,7410,'Ship v2.4 platform release',68,'PRs merged / wk','47'),
  ('mkt','Marketing','Sofia Reyes','Campaigns, content and growth experiments.','#b45309',6400,5120,'Reach 12k qualified leads',57,'Cost per lead','$18.40'),
  ('sales','Sales','Noah Brooks','Pipeline, outreach and deal support.','#7c3aed',5200,3010,'Close $180k new pipeline',74,'Meetings booked','31'),
  ('ops','Operations','Priya Nair','Finance ops, support and internal systems.','#be185d',4600,2890,'Close books in 2 days',91,'Tickets resolved','96%'),
  ('research','Research','Elias Ward','Market intelligence and product research.','#0369a1',3800,2140,'12 competitor dossiers',63,'Reports shipped','9')
on conflict (id) do nothing;

insert into public.employees (id,name,role,department_id,status,model,initials,color,load_pct,quality,done_week,cost_week,focus,skills,autonomy,joined_label,manager_name) values
  ('aria','Aria Vale','Chief of Staff','exec','meeting','Orbit Pro','AV','#1d4ed8',78,98,34,212,'Preparing founder briefing for Thursday board update',array['Planning','Briefings','Prioritisation']::text[],'Approves under $500','Mar 2026','You (Founder)'),
  ('marcus','Marcus Chen','Lead Engineer','eng','working','Orbit Code','MC','#0f766e',92,96,41,388,'Reviewing authentication refactor — PR #482',array['TypeScript','Architecture','Code review']::text[],'Merges after CI green','Feb 2026','Aria Vale'),
  ('sofia','Sofia Reyes','Growth Lead','mkt','working','Orbit Pro','SR','#b45309',84,94,29,246,'Launching spring campaign variant B to 40k audience',array['Campaigns','Copywriting','Analytics']::text[],'Spends under $1,000','Apr 2026','Aria Vale'),
  ('noah','Noah Brooks','Sales Executive','sales','working','Orbit Pro','NB','#7c3aed',71,92,26,198,'Personalising outreach for 18 enterprise accounts',array['Outreach','CRM','Negotiation prep']::text[],'Sends approved sequences','Apr 2026','Aria Vale'),
  ('priya','Priya Nair','Operations Manager','ops','working','Orbit Core','PN','#be185d',66,99,52,164,'Reconciling December invoices against bank feed',array['Finance ops','Support','Process design']::text[],'Pays invoices under $250','Jan 2026','Aria Vale'),
  ('elias','Elias Ward','Research Analyst','research','idle','Orbit Pro','EW','#0369a1',34,97,18,141,'Awaiting brief — competitor pricing sweep complete',array['Market research','Synthesis','Data analysis']::text[],'Publishes internal reports','May 2026','Aria Vale'),
  ('lena','Lena Hoffmann','Product Designer','eng','working','Orbit Vision','LH','#15803d',81,95,22,229,'Finalising onboarding flow — 3 screens remaining',array['UI design','Prototyping','Design systems']::text[],'Ships to staging','Mar 2026','Marcus Chen'),
  ('diego','Diego Fuentes','Content Strategist','mkt','meeting','Orbit Core','DF','#c2410c',58,91,19,118,'In editorial sync — January content calendar',array['SEO','Editorial','Social']::text[],'Publishes approved posts','Jun 2026','Sofia Reyes'),
  ('maya','Maya Okafor','Data Engineer','eng','working','Orbit Code','MO','#0e7490',88,97,31,302,'Backfilling usage events into the warehouse',array['Pipelines','SQL','dbt']::text[],'Runs scheduled jobs','Feb 2026','Marcus Chen'),
  ('tom','Tom Becker','Support Specialist','ops','working','Orbit Core','TB','#a21caf',74,93,88,96,'Answering 6 open tickets — median first reply 4 min',array['Support','Documentation','Triage']::text[],'Refunds under $50','May 2026','Priya Nair'),
  ('ivy','Ivy Zhang','Finance Analyst','ops','paused','Orbit Pro','IZ','#334155',0,96,14,87,'Paused by founder — resumes Monday 09:00',array['Forecasting','Budgeting','Reporting']::text[],'Read-only finance access','Jun 2026','Priya Nair'),
  ('omar','Omar Haddad','SDR','sales','idle','Orbit Core','OH','#6d28d9',41,89,23,104,'Queue empty — next lead batch arrives 14:00',array['Prospecting','Qualification','Email']::text[],'Sends approved sequences','Jul 2026','Noah Brooks')
on conflict (id) do nothing;

insert into public.tasks (id,title,department_id,assignee_id,status,priority,due_label,progress,estimate,tag,brief) values
  ('ORB-241','Board update deck — Q1 operating plan','exec','aria','review','critical','Thu 10:00',90,'6 hrs','Founder','Twelve slides: results, runway, hiring plan and the three decisions needed from the board.'),
  ('ORB-238','Authentication refactor + session hardening','eng','marcus','in-progress','critical','Fri',72,'3 days','Platform','Move sessions to rotating tokens, add device list, keep backward compatibility for mobile clients.'),
  ('ORB-236','Spring campaign — variant B launch','mkt','sofia','in-progress','high','Today 16:00',64,'1 day','Campaign','Launch to 40k audience, hold 10% control, report CTR and CPL after 24 hours.'),
  ('ORB-235','Enterprise outreach — 18 named accounts','sales','noah','in-progress','high','Tomorrow',45,'2 days','Pipeline','Personalised first touch for each account with a relevant customer proof point.'),
  ('ORB-233','December invoice reconciliation','ops','priya','in-progress','medium','Wed',81,'5 hrs','Finance','Match 214 invoices to the bank feed and flag anything over $500 without a PO.'),
  ('ORB-231','Competitor pricing dossier — top 6 rivals','research','elias','review','medium','Today',100,'2 days','Intel','Pricing tiers, packaging changes and discount behaviour, with sources for every claim.'),
  ('ORB-229','Onboarding flow redesign — final screens','eng','lena','in-progress','high','Thu',58,'2 days','Design','Three remaining screens: workspace setup, invite team, first automation.'),
  ('ORB-227','January content calendar','mkt','diego','backlog','medium','Mon',10,'1 day','Content','Sixteen pieces mapped to campaign themes, owners and publish dates assigned.'),
  ('ORB-225','Usage events warehouse backfill','eng','maya','in-progress','medium','Fri',67,'2 days','Data','Backfill 90 days of usage events and validate row counts against billing.'),
  ('ORB-222','Support macros refresh — billing topics','ops','tom','backlog','low','Next wk',0,'3 hrs','Support','Rewrite the 12 most-used macros in the new tone guide and retire stale ones.'),
  ('ORB-220','Cash-flow forecast — rolling 13 weeks','ops','ivy','backlog','high','Mon',25,'1 day','Finance','Update assumptions for payroll, ad spend and the two large renewals.'),
  ('ORB-218','Lead batch qualification — 240 signups','sales','omar','done','medium','Done Tue',100,'4 hrs','Pipeline','Score and route new signups; 38 qualified for sales follow-up.'),
  ('ORB-215','Weekly founder digest — automation','exec','aria','done','medium','Done Mon',100,'3 hrs','Founder','Monday 08:00 digest: KPIs, blockers, decisions needed. Now running on schedule.'),
  ('ORB-212','Landing page A/B test readout','mkt','sofia','done','low','Done Mon',100,'2 hrs','Experiment','Variant B won with +18% conversion at 96% confidence; rolled out to 100%.')
on conflict (id) do nothing;

insert into public.integrations (provider, account_id, status, scopes) values
  ('openrouter', '', 'not_connected', array['chat']::text[]),
  ('meta_ads', '', 'not_connected', array['ads_read']::text[])
on conflict (provider, account_id) do nothing;
