alter table public.requests add column client_token text check(length(client_token) between 1 and 180);
create unique index requests_replay on public.requests(owner_id,guest_hash,client_token) nulls not distinct
  where client_token is not null;

create function public.human_request(actor uuid,digest text,body text,token text) returns uuid
language plpgsql set search_path=public,pg_temp as $$
declare result uuid; previous text;
begin
  if token is null or num_nonnulls(actor,digest)<>1 then raise exception 'INVALID'; end if;
  insert into requests(owner_id,guest_hash,question,client_token) values(actor,digest,body,token)
    on conflict do nothing returning id into result;
  if not found then
    select id,question into strict result,previous from requests where owner_id is not distinct from actor
      and guest_hash is not distinct from digest and client_token=token;
    if body<>previous then raise exception 'CONFLICT'; end if;
  end if;
  perform human_enqueue('request:'||result,'REQUEST_CREATED',jsonb_build_object('requestId',result),now());
  return result;
end $$;
revoke execute on function public.human_request from public,anon,authenticated;
grant execute on function public.human_request to service_role;
