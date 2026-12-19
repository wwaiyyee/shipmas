-- Disposable PostgreSQL only. All generated accounts and tasks roll back.
begin;
do $$
declare
  u uuid[]; site uuid:=gen_random_uuid(); t uuid; slot uuid; sig record;
begin
  assert not has_schema_privilege('authenticated','human_review','usage');
  assert not has_table_privilege('anon','human_review.contributor_signals','select');
  select array_agg(gen_random_uuid()) into u from generate_series(1,4);
  insert into auth.users(id) select unnest(u);
  insert into profiles(id,role,consent_at)
    select x,case when x=u[4] then 'operator' else 'participant' end,now() from unnest(u) x;
  insert into venues(id,name,enabled) values(site,site::text,true);
  for i in 1..10 loop
    t:=(human_create(u[4],null,site,'Test','Count',i::text)->>'taskId')::uuid;
    for j in 1..3 loop
      if j=3 then perform human_assess(t,true); end if;
      slot:=human_claim(u[j],t);
      perform human_submit(u[j],t,slot,case j when 1 then 20 when 2 then 1 else 21 end,clock_timestamp(),null);
    end loop;
    assert not exists(select from human_review.contributor_signals where reports>=i and user_id=any(u));
    perform human_assess(t,false);
    perform human_assess(t,false);
    select * into strict sig from human_review.contributor_signals where user_id=u[2];
    assert sig.reports=i and sig.isolated=i and sig.corroborated=0;
    assert (sig.agreement_pct is null)=(i<5);
    assert ('REPEATED_OUTLIER'=any(sig.review_flags))=(i>=3);
    assert ('REPEATED_PAIR'=any(sig.review_flags))=(i>=5);
    assert ('REPEATED_COUNT'=any(sig.review_flags))=(i>=5);
    assert ('HIGH_VOLUME'=any(sig.review_flags))=(i>=10);
  end loop;
  assert (select agreement_pct=100 and isolated=0 from human_review.contributor_signals where user_id=u[1]);
  assert (select sum(points)=90 from reward_ledger where participant_id=any(u));
  update profiles set consent_at=null where id=u[3];
  assert not exists(select from human_review.contributor_signals where user_id=u[3]);
  assert (select isolated=0 from human_review.contributor_signals where user_id=u[2]);
end $$;
rollback;
