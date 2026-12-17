begin;
set local role service_role;
do $$
declare a uuid; b uuid;
begin
  a:=human_request(null,repeat('a',64),'fixture','same');
  assert a=human_request(null,repeat('a',64),'fixture','same');
  b:=human_request(null,repeat('b',64),'fixture','same');
  assert a<>b;
  assert (select count(*) from workflow_events where payload->>'requestId'=a::text)=1;
  begin perform human_request(null,repeat('a',64),'changed','same'); raise exception 'replay changed question';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
end $$;
rollback;
