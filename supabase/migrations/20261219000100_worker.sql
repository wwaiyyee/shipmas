create function public.human_lease_filtered(batch int, tasks_only boolean) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if tasks_only is null or batch is null or batch not between 1 and 50 then raise exception 'INVALID'; end if;
  update workflow_events set state='FAILED',lease_id=null,lease_until=null
    where (not tasks_only or type in ('TASK_EXPIRY','OBSERVATION_SUBMITTED'))
      and state='LEASED' and lease_until<=now() and attempts>=3;
  with due as (
    select id from workflow_events where attempts<3 and
      (not tasks_only or type in ('TASK_EXPIRY','OBSERVATION_SUBMITTED')) and
      ((state='PENDING' and due_at<=now()) or (state='LEASED' and lease_until<=now()))
      order by due_at,id limit batch for update skip locked
  ), leased as (
    update workflow_events w set state='LEASED',lease_id=gen_random_uuid(),
      lease_until=now()+interval '60 seconds',attempts=attempts+1
      from due where w.id=due.id returning w.*
  )
  select coalesce(jsonb_agg(payload||jsonb_build_object('eventId',id,'type',type,'dedupeKey',dedupe_key,
    'dueAt',due_at,'attempts',attempts,'leaseId',lease_id,'leaseUntil',lease_until)),'[]')
    into result from leased;
  return result;
end $$;

revoke execute on function public.human_lease_filtered(int,boolean) from public,anon,authenticated;
grant execute on function public.human_lease_filtered(int,boolean) to service_role;

create or replace function public.human_lease(batch int) returns jsonb
language sql set search_path=public,pg_temp as $$
  select public.human_lease_filtered(batch,false)
$$;
