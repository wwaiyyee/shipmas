-- Disposable test database with stub auth.users only.
begin;
do $$
declare k text:=gen_random_uuid()::text; target_id uuid; actor_id uuid:=gen_random_uuid(); entry jsonb;
  owner_id uuid:=gen_random_uuid(); site uuid:=gen_random_uuid();
begin
  insert into auth.users(id) values(owner_id),(actor_id);
  insert into profiles(id,role,consent_at) values(owner_id,'operator',now()),(actor_id,'participant',now());
  insert into venues(id,name,enabled) values(site,site::text,true);
  set local role service_role;
  target_id:=(human_create(owner_id,null,site,'Test','Count',k)->>'taskId')::uuid;
  perform human_claim(actor_id,target_id);
  for i in 1..10 loop assert human_rate(k,10); end loop;
  assert not human_rate(k,10);
  update rate_limits set expires_at=now()-interval '1 second' where scope=k;
  assert human_rate(k,10);
  entry:=human_board(target_id,actor_id)->0;
  assert entry->'ownAssignment'->>'assignmentId' is not null;
  assert human_board(target_id,null)->0->>'ownAssignment' is null;
  assert human_board(target_id,gen_random_uuid())->0->>'ownAssignment' is null;
  assert entry::text not like '%'||actor_id||'%';
end $$;
rollback;
