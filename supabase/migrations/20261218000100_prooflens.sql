alter table public.sandbox_jobs
  add column client_token uuid,
  add column started_at timestamptz not null default clock_timestamp();
create unique index sandbox_owner_token on public.sandbox_jobs(owner_id,guest_hash,client_token)
  nulls not distinct where client_token is not null;
create index sandbox_budget on public.sandbox_jobs(started_at);

-- Only the transaction that wins the reservation may launch a paid session.
create function public.prooflens_reserve(actor uuid,digest text,token uuid,records jsonb,daily int)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare job sandbox_jobs; stamp timestamptz;
begin
  if num_nonnulls(actor,digest)<>1 or token is null or daily is null or daily not between 1 and 100
     or jsonb_typeof(records) is distinct from 'array' or jsonb_array_length(records) not between 2 and 3
    then raise exception 'INVALID'; end if;
  perform pg_advisory_xact_lock(18731620);
  stamp:=clock_timestamp();
  select * into job from sandbox_jobs where client_token=token
    and owner_id is not distinct from actor and guest_hash is not distinct from digest;
  if found then
    if job.input<>records then raise exception 'CONFLICT'; end if;
    return jsonb_build_object('jobId',job.id,'launch',false);
  end if;
  update sandbox_jobs set status='EXPIRED' where status in ('PENDING','RUNNING') and expires_at<=stamp;
  if exists(select from sandbox_jobs where status in ('PENDING','RUNNING'))
    or (select count(*) from sandbox_jobs where started_at>=date_trunc('day',stamp,'UTC'))>=daily
    or (select count(*) from sandbox_jobs where started_at>stamp-interval '1 minute'
        and owner_id is not distinct from actor and guest_hash is not distinct from digest)>=2
    then raise exception 'LIMITED'; end if;
  insert into sandbox_jobs(owner_id,guest_hash,client_token,status,input,started_at,expires_at)
    values(actor,digest,token,'RUNNING',records,stamp,stamp+interval '3 minutes') returning * into job;
  return jsonb_build_object('jobId',job.id,'launch',true);
end $$;
revoke execute on function public.prooflens_reserve from public,anon,authenticated;
grant execute on function public.prooflens_reserve to service_role;
