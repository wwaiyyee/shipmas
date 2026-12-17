begin;
set local role service_role;
do $$
declare target uuid; answer jsonb; venue uuid:=gen_random_uuid();
begin
  target:=human_request(null,repeat('b',64),'fixture',gen_random_uuid()::text);
  assert human_decision(target,null)->>'kind'='PENDING';
  answer:=human_decision(target,'{"kind":"CLARIFY"}');
  assert human_decision(target,'{"kind":"REJECT"}')=answer;
  assert (select state='NEEDS_CLARIFICATION' from requests where id=target);
  target:=human_request(null,repeat('b',64),'fixture',gen_random_uuid()::text);
  insert into venues(id,name,enabled) values(venue,venue::text,true);
  answer:=human_decision(target,jsonb_build_object('kind','DRAFT','draft',jsonb_build_object(
    'locationId',venue,'title','Queue','instructions','Count','taskType','QUEUE_COUNT')));
  assert human_decision(target,null)=answer;
  assert human_decision(target,'{"kind":"CLARIFY"}')=answer;
  assert human_query_slot(1);
  assert not human_query_slot(1);
  update rate_limits set expires_at=now()-interval '1 second' where scope='query-cooldown';
  assert not human_query_slot(1);
end $$;
rollback;
