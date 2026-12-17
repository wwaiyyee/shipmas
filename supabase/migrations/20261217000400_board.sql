create function public.human_rate(bucket text, ceiling int) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare hits_now int;
begin
  if ceiling not between 1 and 10 or ceiling is null then raise exception 'INVALID'; end if;
  insert into rate_limits(scope,hits,expires_at) values(bucket,1,now()+interval '1 minute')
    on conflict(scope) do update set
      hits=case when rate_limits.expires_at<=now() then 1 else least(rate_limits.hits+1,ceiling+1) end,
      expires_at=case when rate_limits.expires_at<=now() then now()+interval '1 minute' else rate_limits.expires_at end
    returning hits into hits_now;
  return hits_now<=ceiling;
end $$;

create function public.human_board(target uuid,actor uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(item order by deadline),'[]') from (
    select t.expires_at deadline,jsonb_build_object(
      'taskId',t.id,'title',t.title,'instructions',t.instructions,'locationId',t.venue_id,
      'venue',v.name,'expiresAt',t.expires_at,'state',t.state,
      'remaining',greatest(0,t.capacity-(select count(*) from assignments where task_id=t.id)),
      'ownAssignment',case when target is not null then
        (select jsonb_build_object('assignmentId',a.id,'state',a.state)
         from assignments a where a.task_id=t.id and a.user_id=actor) end
    ) item from tasks t join venues v on v.id=t.venue_id
    where v.enabled and (t.id=target or (target is null and t.state in ('OPEN','COLLECTING')
      and t.expires_at>now() and t.capacity>(select count(*) from assignments where task_id=t.id)))
    order by t.expires_at,t.id limit 100
  ) board
$$;
revoke execute on function public.human_rate,public.human_board from public,anon,authenticated;
grant execute on function public.human_rate,public.human_board to service_role;
