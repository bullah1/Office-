-- ORBIT automation runs (Phase A autonomous engine).
-- Run once in Supabase SQL Editor. Idempotent.
-- Until this runs, the engine falls back to agent_runs + activity_log.

create table if not exists public.automation_runs (
  id             uuid primary key default gen_random_uuid(),
  workflow_id    text not null,
  workflow_name  text not null default '',
  trigger        text not null default 'manual'
                 check (trigger in ('schedule','manual','webhook')),
  status         text not null default 'succeeded'
                 check (status in ('succeeded','failed')),
  owner          text not null default '',
  headline       text not null default '',
  output         text not null default '',
  model          text not null default '',
  needs_approval boolean not null default false,
  error          text not null default '',
  started_at     timestamptz,
  finished_at    timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists automation_runs_workflow_idx
  on public.automation_runs(workflow_id, created_at desc);

alter table public.automation_runs enable row level security;
drop policy if exists founder_full_access on public.automation_runs;
create policy founder_full_access on public.automation_runs
  for all to authenticated using (true) with check (true);
revoke all on public.automation_runs from anon;
grant select, insert, update, delete on public.automation_runs to authenticated;
-- service_role (cron server writes) bypasses RLS by design; that key lives
-- ONLY in Vercel server env (SUPABASE_SERVICE_ROLE_KEY), never in the repo.
