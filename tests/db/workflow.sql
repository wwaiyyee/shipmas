begin;
set local role service_role;
do $$
declare k text:=gen_random_uuid()::text; body jsonb:=jsonb_build_object('requestId',gen_random_uuid());
  e uuid; first_lease uuid; second_lease uuid;
begin
  e:=human_enqueue(k,'REQUEST_CREATED',body,now()-interval '1 day');
  assert e=human_enqueue(k,'REQUEST_CREATED',body,now());
  first_lease:=(human_lease(1)->0->>'leaseId')::uuid;
  assert first_lease=(select lease_id from workflow_events where id=e);
  update workflow_events set lease_until=now()-interval '1 second' where id=e;
  second_lease:=(human_lease(1)->0->>'leaseId')::uuid;
  assert first_lease<>second_lease;
  begin perform human_ack(e,first_lease,true); raise exception 'stale worker succeeded';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  perform human_ack(e,second_lease,false);
  assert (select state='PENDING' and due_at>now() from workflow_events where id=e);
  update workflow_events set due_at=now()-interval '1 day' where id=e;
  perform human_ack(e,(human_lease(1)->0->>'leaseId')::uuid,false);
  assert (select state='FAILED' and attempts=3 from workflow_events where id=e);
end $$;
rollback;
