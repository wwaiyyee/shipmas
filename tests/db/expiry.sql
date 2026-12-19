-- Disposable PostgreSQL with stub auth.users only.
begin;
do $$
declare op uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  site uuid:=gen_random_uuid(); t uuid; slot uuid; actor uuid;
begin
  insert into auth.users(id) values(op),(a),(b);
  insert into profiles(id,role,consent_at) values(op,'operator',now()),(a,'participant',now()),(b,'participant',now());
  insert into venues(id,name,enabled) values(site,site::text,true);
  t:=(human_create(op,null,site,'Test','Count','expiry')->>'taskId')::uuid;
  foreach actor in array array[a,b] loop
    slot:=human_claim(actor,t);
    perform human_submit(actor,t,slot,case when actor=a then 13 else 16 end,clock_timestamp(),null);
  end loop;
  perform human_assess(t,true);
  assert human_expire_due()=0;
  update tasks set created_at=now()-interval '301 seconds',expires_at=now()-interval '1 second' where id=t;
  update workflow_events set due_at=now()-interval '1 second',state='LEASED',lease_id=gen_random_uuid(),
    lease_until=now()+interval '30 seconds',attempts=1 where dedupe_key='expiry:'||t;
  assert human_expire_due()=0;
  update workflow_events set lease_until=now()-interval '1 second' where dedupe_key='expiry:'||t;
  assert human_expire_due()=1;
  assert human_expire_due()=0;
  assert (select state='DONE' and attempts=2 from workflow_events where dedupe_key='expiry:'||t);
  assert (select verdict='CONTRADICTORY' from assessments where task_id=t);
  assert (select count(*)=2 and sum(points)=6 from reward_ledger where participant_id in (a,b));
  assert not has_function_privilege('authenticated','human_expire_due()','execute');
end $$;
rollback;
