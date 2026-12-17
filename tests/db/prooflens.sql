begin;
set local role service_role;
do $$
declare k uuid:=gen_random_uuid(); g text:=repeat('d',64); rows jsonb:='[{"count":0},{"count":2}]'; j jsonb;
begin
  j:=prooflens_reserve(null,g,k,rows,2);
  assert (j->>'launch')::boolean;
  assert prooflens_reserve(null,g,k,rows,2)=j||'{"launch":false}'::jsonb;
  begin perform prooflens_reserve(null,g,k,'[{},{}]',2); raise exception 'changed input accepted';
  exception when raise_exception then if sqlerrm<>'CONFLICT' then raise; end if; end;
  begin perform prooflens_reserve(null,repeat('e',64),k,rows,2); raise exception 'second launch accepted';
  exception when raise_exception then if sqlerrm<>'LIMITED' then raise; end if; end;
  update sandbox_jobs set expires_at=now()-interval '1 second' where id=(j->>'jobId')::uuid;
  perform prooflens_reserve(null,g,gen_random_uuid(),rows,2);
  assert (select status='EXPIRED' from sandbox_jobs where id=(j->>'jobId')::uuid);
  update sandbox_jobs set status='FAILED' where status='RUNNING';
  begin perform prooflens_reserve(null,repeat('e',64),k,rows,2); raise exception 'daily limit bypassed';
  exception when raise_exception then if sqlerrm<>'LIMITED' then raise; end if; end;
end $$;
rollback;
