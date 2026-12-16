create function public.human_create(actor uuid, request uuid, venue uuid, heading text, body text, token text)
returns jsonb language plpgsql set search_path = public,pg_temp as $$
declare t tasks; k text;
begin
  if request is null then
    if not exists(select from profiles where id=actor and role='operator') then raise exception 'FORBIDDEN'; end if;
  elsif actor is not null then raise exception 'FORBIDDEN';
  else
    perform 1 from requests where id=request for update;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
  if not exists(select from venues where id=venue and enabled) then raise exception 'NOT_FOUND'; end if;
  k := case when request is null then actor::text||':'||token else 'request:'||request end;
  select * into t from tasks where mutation_key=k;
  if not found then
    if request is not null then
      update requests set state='WAITING_FOR_HUMANS',version=version+1 where id=request and state='PENDING';
      if not found then raise exception 'CONFLICT'; end if;
    end if;
    insert into tasks(request_id,created_by,venue_id,title,instructions,mutation_key)
      values(request,actor,venue,heading,body,k) on conflict(mutation_key) do nothing returning * into t;
    if not found then select * into strict t from tasks where mutation_key=k; end if;
  end if;
  if (t.venue_id,t.title,t.instructions) is distinct from (venue,heading,body) then raise exception 'CONFLICT'; end if;
  insert into workflow_events(dedupe_key,type,payload,due_at)
    values('expiry:'||t.id,'TASK_EXPIRY',jsonb_build_object('taskId',t.id),t.expires_at)
    on conflict(dedupe_key) do nothing;
  return jsonb_build_object('taskId',t.id,'expiresAt',t.expires_at);
end $$;

create function public.human_claim(actor uuid, target uuid) returns uuid
language plpgsql set search_path = public,pg_temp as $$
declare t tasks; result uuid;
begin
  select * into t from tasks where id=target for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not exists(select from profiles where id=actor and consent_at is not null)
    or actor=t.created_by or exists(select from requests where id=t.request_id and owner_id=actor)
    then raise exception 'FORBIDDEN'; end if;
  if t.state not in ('OPEN','COLLECTING') or clock_timestamp()>=t.expires_at
    or not exists(select from venues where id=t.venue_id and enabled)
    or (select count(*) from assignments where task_id=target)>=t.capacity
    or exists(select from assignments where task_id=target and user_id=actor)
    then raise exception 'CONFLICT'; end if;
  insert into assignments(task_id,user_id) values(target,actor) returning id into result;
  update tasks set state='COLLECTING',version=version+1 where id=target;
  return result;
end $$;

create function public.human_submit(actor uuid,target uuid,assignment uuid,amount int,observed timestamptz,memo text)
returns uuid language plpgsql set search_path = public,pg_temp as $$
declare t tasks; a assignments; received timestamptz; result uuid;
begin
  select * into t from tasks where id=target for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into a from assignments where id=assignment and task_id=target and user_id=actor;
  if not found or not exists(select from profiles where id=actor and consent_at is not null)
    then raise exception 'FORBIDDEN'; end if;
  received := clock_timestamp();
  if t.state<>'COLLECTING' or a.state<>'CLAIMED' or received>=t.expires_at
    or not exists(select from venues where id=t.venue_id and enabled) then raise exception 'CONFLICT'; end if;
  if observed<t.created_at or observed>=t.expires_at or observed>received+interval '30 seconds'
    or amount not between 0 and 10000 or length(memo)>500 then raise exception 'INVALID'; end if;
  insert into submissions(assignment_id,count,observed_at,received_at,note)
    values(assignment,amount,observed,received,memo) returning id into result;
  update assignments set state='SUBMITTED' where id=assignment;
  insert into workflow_events(dedupe_key,type,payload,due_at)
    values('submitted:'||result,'OBSERVATION_SUBMITTED',jsonb_build_object('taskId',target),received);
  if (select count(*) from assignments where task_id=target and state='SUBMITTED')=t.capacity then
    update tasks set state='ASSESSING',version=version+1 where id=target;
  end if;
  return result;
end $$;

create function public.human_assess(target uuid, additional boolean)
returns jsonb language plpgsql set search_path = public,pg_temp as $$
<<assessment_block>>
declare t tasks; n int; lo int; hi int; times jsonb; v text; result jsonb; expired boolean; valid uuid[];
begin
  select * into t from tasks where id=target for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if t.state in ('CANCELLED','FAILED') then raise exception 'CONFLICT'; end if;
  if t.state in ('COMPLETED','EXPIRED') then
    if additional then raise exception 'CONFLICT'; end if;
    select report into strict result from assessments where task_id=target;
    return result;
  end if;
  expired := clock_timestamp()>=t.expires_at;
  select count(*),min(s.count),max(s.count),jsonb_agg(s.observed_at order by s.observed_at),array_agg(s.id)
    into n,lo,hi,times,valid from submissions s join assignments a on a.id=s.assignment_id
    join profiles p on p.id=a.user_id where a.task_id=target and a.state='SUBMITTED' and p.consent_at is not null;
  v := case when n<2 then 'INSUFFICIENT' when hi-lo<=2 then 'CONSISTENT' else 'CONTRADICTORY' end;
  if additional then
    if expired or n<>2 or v<>'CONTRADICTORY' then raise exception 'CONFLICT'; end if;
    update tasks set capacity=3,state='COLLECTING',version=version+1 where id=target and capacity=2;
    return jsonb_build_object('taskId',target,'expiresAt',t.expires_at);
  end if;
  if not expired and (n<t.capacity or (n=2 and v='CONTRADICTORY')) then raise exception 'CONFLICT'; end if;
  result := jsonb_build_object('verdict',v,'min',lo,'max',hi,'contributorCount',n,
    'observedAt',coalesce(times,'[]'::jsonb),'physicalPresenceVerified',false,
    'limitations',jsonb_build_array('Self-reported. Agreement cannot verify presence or truth.'));
  insert into assessments(task_id,verdict,report) values(target,v,result);
  insert into reward_ledger(submission_id,participant_id)
    select s.id,a.user_id from submissions s join assignments a on a.id=s.assignment_id where s.id=any(valid);
  update assignments set state='EXPIRED' where task_id=target and state='CLAIMED';
  update tasks set state=case when n<2 then 'EXPIRED' else 'COMPLETED' end,version=version+1 where id=target;
  if t.request_id is not null then
    update requests set state=case when n<2 then 'INSUFFICIENT' else 'COMPLETED' end,
      result=assessment_block.result,version=version+1 where id=t.request_id and state in ('WAITING_FOR_HUMANS','ASSESSING');
    if not found then raise exception 'CONFLICT'; end if;
  end if;
  return result;
end $$;

revoke execute on function public.human_create,public.human_claim,public.human_submit,public.human_assess from public,anon,authenticated;
grant execute on function public.human_create,public.human_claim,public.human_submit,public.human_assess to service_role;
