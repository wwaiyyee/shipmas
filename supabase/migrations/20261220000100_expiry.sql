-- Keep expiry independent of the browser, inference and GitHub runner availability.
create function public.human_expire_due() returns integer
language plpgsql set search_path=public,pg_temp as $$
declare e record; processed integer:=0;
begin
  for e in
    select id,payload,attempts from workflow_events
    where type='TASK_EXPIRY' and attempts<3 and due_at<=now()
      and (state='PENDING' or (state='LEASED' and lease_until<=now()))
    order by due_at,id limit 20 for update skip locked
  loop
    begin
      perform human_assess((e.payload->>'taskId')::uuid,false);
      update workflow_events set state='DONE',attempts=attempts+1,lease_id=null,lease_until=null
        where id=e.id;
      processed:=processed+1;
    exception when others then
      raise warning 'Expiry event % failed with SQLSTATE %',e.id,sqlstate;
      update workflow_events set attempts=attempts+1,
        state=case when attempts>=2 then 'FAILED' else 'PENDING' end,
        due_at=clock_timestamp()+interval '5 seconds'*(attempts+1),
        lease_id=null,lease_until=null where id=e.id;
    end;
  end loop;
  return processed;
end $$;
revoke execute on function public.human_expire_due() from public,anon,authenticated,service_role;

-- Plain PostgreSQL test instances do not ship the Supabase Cron extension.
do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('human-task-expiry','15 seconds','select public.human_expire_due()');
  else
    raise notice 'pg_cron unavailable. Scheduled expiry requires Supabase Cron.';
  end if;
end $$;
