begin;
set local role service_role;
do $$
declare r uuid; k text; kind text; t uuid; batch_size int; result jsonb;
begin
  r:=human_enqueue(gen_random_uuid()::text,'REQUEST_CREATED',
    jsonb_build_object('requestId',gen_random_uuid()),now()-interval '2 days');
  for batch_size in 1..50 loop
    foreach kind in array array['TASK_EXPIRY','OBSERVATION_SUBMITTED'] loop
      k:=gen_random_uuid()::text;
      t:=human_enqueue(k,kind,jsonb_build_object('taskId',gen_random_uuid()),now()-interval '1 day');
      result:=human_lease_filtered(batch_size,true);
      assert jsonb_array_length(result)=1 and (result->0->>'eventId')::uuid=t;
      perform human_ack(t,(result->0->>'leaseId')::uuid,true);
      assert human_lease_filtered(batch_size,true)='[]'::jsonb;
      assert (select state='PENDING' and attempts=0 from workflow_events where id=r);
    end loop;
  end loop;
  assert (human_lease(1)->0->>'eventId')::uuid=r;
end $$;
rollback;
