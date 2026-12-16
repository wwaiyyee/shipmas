begin;
set local role service_role;
do $$
declare k text:=gen_random_uuid()::text; target_id uuid; actor_id uuid; entry jsonb;
begin
  for i in 1..10 loop assert human_rate(k,10); end loop;
  assert not human_rate(k,10);
  update rate_limits set expires_at=now()-interval '1 second' where scope=k;
  assert human_rate(k,10);
  select task_id,user_id into strict target_id,actor_id from assignments limit 1;
  entry:=human_board(target_id,actor_id)->0;
  assert entry->'ownAssignment'->>'assignmentId' is not null;
  assert human_board(target_id,null)->0->>'ownAssignment' is null;
  assert human_board(target_id,gen_random_uuid())->0->>'ownAssignment' is null;
  assert entry::text not like '%'||actor_id||'%';
end $$;
rollback;
