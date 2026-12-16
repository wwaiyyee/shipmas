create function public.human_enqueue(token text,kind text,body jsonb,due timestamptz)
returns uuid language plpgsql set search_path=public,pg_temp as $$
declare e workflow_events;
begin
  insert into workflow_events(dedupe_key,type,payload,due_at) values(token,kind,body,due)
    on conflict(dedupe_key) do nothing;
  select * into strict e from workflow_events where dedupe_key=token;
  if e.payload<>body or e.type<>kind then raise exception 'CONFLICT'; end if;
  return e.id;
end $$;

create function public.human_lease(batch int) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if batch is null or batch not between 1 and 50 then raise exception 'INVALID'; end if;
  update workflow_events set state='FAILED',lease_id=null,lease_until=null
    where state='LEASED' and lease_until<=now() and attempts>=3;
  with due as (
    select id from workflow_events where attempts<3 and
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

create function public.human_ack(target uuid,lease uuid,success boolean) returns boolean
language plpgsql set search_path=public,pg_temp as $$
begin
  update workflow_events set state=case when success then 'DONE' when attempts>=3 then 'FAILED' else 'PENDING' end,
    due_at=case when success then due_at else clock_timestamp()+interval '5 seconds'*attempts end,
    lease_id=null,lease_until=null
    where id=target and lease_id=lease and state='LEASED' and lease_until>clock_timestamp();
  if not found then raise exception 'CONFLICT'; end if;
  return true;
end $$;

create function public.human_reports(target uuid) returns jsonb language sql stable
set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('submissionId',s.id,'count',s.count,
    'observedAt',s.observed_at,'receivedAt',s.received_at) order by s.observed_at),'[]')
  from submissions s join assignments a on s.assignment_id=a.id join profiles p on p.id=a.user_id
    join tasks t on t.id=a.task_id
  where a.task_id=target and a.state='SUBMITTED' and p.consent_at is not null and t.state not in ('FAILED','CANCELLED')
$$;

-- Select one completed task first. Never replace a stale or disputed report with a more convenient one.
create function public.human_latest(venue uuid) returns jsonb language sql stable
set search_path=public,pg_temp as $$
  select jsonb_build_object('taskId',t.id,'reports',human_reports(t.id),'asOf',statement_timestamp())
  from tasks t join venues v on v.id=t.venue_id join assessments r on r.task_id=t.id
  where t.state='COMPLETED' and v.enabled and v.id=venue
  order by r.created_at desc,t.id desc limit 1
$$;

revoke execute on function public.human_enqueue,public.human_lease,public.human_ack,public.human_reports,public.human_latest from public,anon,authenticated;
grant execute on function public.human_enqueue,public.human_lease,public.human_ack,public.human_reports,public.human_latest to service_role;
