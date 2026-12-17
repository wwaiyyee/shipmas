alter table public.requests add column draft_decision jsonb;

create function public.human_decision(target uuid, choice jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare r requests;
begin
  select * into strict r from requests where id=target for update;
  if r.state='CANCELLED' then return jsonb_build_object('kind','REJECT'); end if;
  if r.draft_decision is not null then return r.draft_decision; end if;
  if r.state<>'PENDING' then raise exception 'CONFLICT'; end if;
  if choice is null then
    return jsonb_build_object('kind','PENDING','question',r.question);
  end if;
  if coalesce(choice->>'kind','') not in ('DRAFT','CLARIFY','REJECT') then raise exception 'INVALID'; end if;
  if choice->>'kind'='DRAFT' and not exists(
    select from venues where enabled and id=(choice#>>'{draft,locationId}')::uuid
  ) then raise exception 'INVALID'; end if;
  update requests set draft_decision=choice,version=version+1,
    state=case choice->>'kind' when 'CLARIFY' then 'NEEDS_CLARIFICATION'
      when 'REJECT' then 'FAILED' else 'PENDING' end where id=target;
  return choice;
end $$;
revoke execute on function public.human_decision from public,anon,authenticated;
grant execute on function public.human_decision to service_role;

-- The query model call times out after five seconds. Serialize admissions
-- with a six-second cooldown and a durable daily ceiling.
create function public.human_query_slot(daily int) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare n int;
begin
  if daily is null or daily not between 1 and 10000 then raise exception 'INVALID'; end if;
  insert into rate_limits(scope,hits,expires_at) values('query-cooldown',1,now()+interval '6 seconds')
    on conflict(scope) do update set expires_at=excluded.expires_at where rate_limits.expires_at<=now();
  if not found then return false; end if;
  insert into rate_limits(scope,hits,expires_at)
    values('query-daily',1,date_trunc('day',now(),'UTC')+interval '24 hours')
    on conflict(scope) do update set
      hits=case when rate_limits.expires_at<=now() then 1 else rate_limits.hits+1 end,
      expires_at=excluded.expires_at
    where rate_limits.expires_at<=now() or rate_limits.hits<daily
    returning hits into n;
  return n is not null;
end $$;
revoke execute on function public.human_query_slot from public,anon,authenticated;
grant execute on function public.human_query_slot to service_role;
