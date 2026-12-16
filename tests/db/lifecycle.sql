-- Run only on a disposable test database with a stub auth.users(id uuid).
begin;
do $$
declare u uuid[]; site uuid:=gen_random_uuid(); t uuid; a uuid; b uuid; c uuid;
  r jsonb; original timestamptz; req uuid:=gen_random_uuid();
begin
  select array_agg(gen_random_uuid()) into u from generate_series(1,5);
  insert into auth.users select unnest(u);
  insert into profiles(id,role,consent_at)
    select x,case when x=u[1] then 'operator' else 'participant' end,
      case when x<>u[5] then now() end from unnest(u) x;
  insert into venues(id,name,enabled) values(site,site::text,true);
  if has_function_privilege('authenticated','human_claim(uuid,uuid)','execute')
    or has_table_privilege('anon','submissions','select') then raise exception 'public access'; end if;
  insert into requests(id,owner_id,question) values(req,u[1],'Test?');
  set local role service_role;
  t:=(human_create(null,req,site,'Test','Count','test')->>'taskId')::uuid;
  assert t=(human_create(null,req,site,'Test','Count','test')->>'taskId')::uuid;
  select expires_at into original from tasks where id=t;
  begin perform human_claim(u[5],t); raise exception 'missing consent';
  exception when raise_exception then if sqlerrm<>'FORBIDDEN' then raise; end if; end;
  a:=human_claim(u[2],t);
  begin perform human_claim(u[2],t); raise exception 'duplicate claim';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  b:=human_claim(u[3],t);
  begin perform human_claim(u[4],t); raise exception 'capacity';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  begin perform human_submit(u[3],t,a,0,now(),null); raise exception 'wrong owner';
  exception when raise_exception then if sqlerrm<>'FORBIDDEN' then raise; end if; end;
  begin perform human_submit(u[2],t,a,1,now()+interval '40 seconds',null); raise exception 'future';
  exception when raise_exception then if sqlerrm<>'INVALID' then raise; end if; end;
  perform human_submit(u[2],t,a,8,now(),'private');
  begin perform human_submit(u[2],t,a,8,now(),null); raise exception 'duplicate';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  perform human_submit(u[3],t,b,11,now(),null);
  begin perform human_assess(t,false); raise exception 'early finalization';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  perform human_assess(t,true);
  assert original=(select expires_at from tasks where id=t);
  c:=human_claim(u[4],t);
  perform human_submit(u[4],t,c,9,now(),null);
  r:=human_assess(t,false);
  assert r->>'verdict'='CONTRADICTORY' and r->>'contributorCount'='3' and r::text not like '%private%';
  assert human_assess(t,false)=r;
  assert (select sum(points) from reward_ledger where participant_id=any(u))=9;
  assert (select result from requests where id=req)=r;
  t:=(human_create(u[1],null,site,'Test','Count','test')->>'taskId')::uuid;
  a:=human_claim(u[2],t);
  update tasks set created_at=now()-interval '301 seconds',expires_at=now()-interval '1 second' where id=t;
  begin perform human_submit(u[2],t,a,1,now(),null); raise exception 'late';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  assert human_assess(t,false)->>'verdict'='INSUFFICIENT';
  reset role;
end $$;
rollback;
