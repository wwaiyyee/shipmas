create table public.profiles (
  id uuid primary key references auth.users,
  role text not null default 'participant' check(role in ('participant','operator')),
  consent_at timestamptz
);
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, aliases text[] not null default '{}',
  enabled boolean not null default false
);
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users, guest_hash text check(guest_hash ~ '^[0-9a-f]{64}$'),
  check(num_nonnulls(owner_id,guest_hash)=1),
  question text not null check(length(trim(question)) between 1 and 1000),
  state text not null default 'PENDING' check(state in
    ('PENDING','NEEDS_CLARIFICATION','WAITING_FOR_HUMANS','ASSESSING','COMPLETED','INSUFFICIENT','FAILED','CANCELLED')),
  result jsonb, version int not null default 0
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  request_id uuid unique references public.requests,
  venue_id uuid not null references public.venues,
  created_by uuid references public.profiles,
  check(num_nonnulls(request_id,created_by)=1),
  mutation_key text unique not null check(length(mutation_key) between 1 and 256),
  title text not null check(length(trim(title)) between 1 and 120),
  instructions text not null check(length(trim(instructions)) between 1 and 500),
  created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '300 seconds',
  check(expires_at=created_at+interval '300 seconds'),
  capacity int not null default 2 check(capacity in (2,3)),
  version int not null default 0,
  state text not null default 'OPEN' check(state in
    ('OPEN','COLLECTING','ASSESSING','COMPLETED','EXPIRED','FAILED','CANCELLED'))
);
create index tasks_available on public.tasks(state,expires_at);
create index tasks_latest on public.tasks(venue_id,created_at desc) where state='COMPLETED';
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks,
  user_id uuid not null references public.profiles,
  claimed_at timestamptz not null default clock_timestamp(),
  state text not null default 'CLAIMED' check(state in ('CLAIMED','SUBMITTED','EXPIRED','CANCELLED')),
  unique(task_id,user_id)
);
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid unique not null references public.assignments,
  count int not null check(count between 0 and 10000),
  observed_at timestamptz not null, received_at timestamptz not null default clock_timestamp(),
  note text check(length(note)<=500),
  check(observed_at<=received_at+interval '30 seconds')
);
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid unique references public.tasks,
  owner_id uuid references auth.users, guest_hash text check(guest_hash ~ '^[0-9a-f]{64}$'),
  check(num_nonnulls(task_id,owner_id,guest_hash)=1),
  verdict text not null check(verdict in ('CONSISTENT','CONTRADICTORY','INSUFFICIENT')),
  report jsonb not null, created_at timestamptz not null default clock_timestamp()
);
create table public.reward_ledger (
  submission_id uuid primary key references public.submissions,
  participant_id uuid not null references public.profiles,
  points int not null default 3 check(points=3), awarded_at timestamptz not null default clock_timestamp()
);
create index rewards_by_user on public.reward_ledger(participant_id,awarded_at desc);
create table public.workflow_events (
  id uuid primary key default gen_random_uuid(), dedupe_key text unique not null,
  type text not null check(type in ('REQUEST_CREATED','TASK_EXPIRY','OBSERVATION_SUBMITTED')),
  payload jsonb not null, state text not null default 'PENDING' check(state in ('PENDING','LEASED','DONE','FAILED')),
  attempts int not null default 0 check(attempts between 0 and 3),
  due_at timestamptz not null, lease_id uuid, lease_until timestamptz,
  check((state='LEASED')=(lease_id is not null and lease_until is not null))
);
create index events_due on public.workflow_events(state,due_at);
create index events_recover on public.workflow_events(lease_until) where state='LEASED';
create table public.sandbox_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users, guest_hash text check(guest_hash ~ '^[0-9a-f]{64}$'),
  check(num_nonnulls(owner_id,guest_hash)=1),
  status text not null check(status in ('PENDING','RUNNING','COMPLETED','FAILED','EXPIRED')),
  input jsonb not null, output jsonb, execution_ref text unique, expires_at timestamptz not null
);
create table public.rate_limits (
  scope text primary key, hits integer not null check(hits>=0), expires_at timestamptz not null
);

-- Server-only access. Browser roles have neither table privileges nor RLS policies.
do $$
declare t text;
begin
  foreach t in array array['profiles','venues','requests','tasks','assignments','submissions',
    'assessments','reward_ledger','workflow_events','sandbox_jobs','rate_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update on public.%I to service_role',t);
  end loop;
end $$;
