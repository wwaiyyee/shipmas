-- Disposable PostgreSQL only. The persisted draft is a test input, not provider proof.
begin;
do $$
declare
  site uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  req uuid; t uuid; result jsonb; draft jsonb; event jsonb; slot uuid;
begin
  insert into auth.users(id) values(a),(b);
  insert into profiles(id,consent_at) values(a,now()),(b,now());
  insert into venues(id,name,enabled) values(site,site::text,true);
  set local role service_role;
  req:=human_request(null,repeat('e',64),'Count the queue',gen_random_uuid()::text);
  event:=human_lease(1)->0;
  assert event->>'requestId'=req::text;
  draft:=human_decision(req,jsonb_build_object('kind','DRAFT','draft',jsonb_build_object(
    'locationId',site,'taskType','QUEUE_COUNT','title','Count','instructions','Exclude staff')));
  t:=(human_create(null,req,site,'Count','Exclude staff',event->>'dedupeKey')->>'taskId')::uuid;
  perform human_ack((event->>'eventId')::uuid,(event->>'leaseId')::uuid,true);
  assert (select state='WAITING_FOR_HUMANS' and draft_decision=draft from requests where id=req);
  slot:=human_claim(a,t);
  perform human_submit(a,t,slot,0,clock_timestamp(),null);
  slot:=human_claim(b,t);
  perform human_submit(b,t,slot,4,clock_timestamp(),null);
  update tasks set created_at=now()-interval '301 seconds',expires_at=now()-interval '1 second' where id=t;
  begin
    perform human_assess(t,true);
    raise exception 'late third accepted';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  result:=human_assess(t,false);
  assert result->>'verdict'='CONTRADICTORY';
  assert human_assess(t,false)=result;
  assert (select state='COMPLETED' and requests.result=result_report.report from requests
    join assessments result_report on result_report.task_id=t where requests.id=req);
  assert human_latest(site)->>'taskId'=t::text;
  assert (select count(*)=2 and sum(points)=6 from reward_ledger where participant_id in (a,b));
end $$;
rollback;
