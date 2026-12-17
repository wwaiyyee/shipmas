-- Explicit development fixture only. Never used by public tasks or live evidence.
create schema if not exists dev_fixtures;
revoke all on schema dev_fixtures from public;
create table if not exists dev_fixtures.synthetic_queue (
  sample_id int primary key check (sample_id between 1 and 1000),
  source text not null check (source = 'SYNTHETIC'),
  venue text not null,
  task_no int not null,
  reporter_no int not null,
  observed_at timestamptz not null,
  received_at timestamptz not null,
  queue_count int not null check (queue_count between 0 and 10000),
  task_verdict text not null,
  unique (task_no, reporter_no)
);
revoke all on dev_fixtures.synthetic_queue from public;

-- Each block of five tasks has one single, three pairs and one triple.
with tasks as (
  select i, i%5 as scenario, (i*17+i/10)%28 as baseline,
    timestamptz '2026-11-01 08:00:00+08' + (i/25)*interval '1 day'
      + (i%25)*interval '30 minutes' as started
  from generate_series(0,499) as t(i)
), reports as (
  select i, j, started + j*interval '40 seconds' as observed,
    baseline + case when j=1 then 0 when j=3 then 1
      when scenario>=3 then 3+i%6 else i%3 end as amount
  from tasks cross join lateral generate_series(1,
    case scenario when 0 then 1 when 4 then 3 else 2 end) as r(j)
)
insert into dev_fixtures.synthetic_queue
select row_number() over(order by i,j), 'SYNTHETIC',
  'Demo Cafe '||lpad((1+(i+i/10)%10)::text,2,'0'), i+1, j,
  observed, observed + interval '5 seconds', amount,
  case when count(*) over w<2 then 'INSUFFICIENT'
       when max(amount) over w-min(amount) over w<=2 then 'CONSISTENT'
       else 'CONTRADICTORY' end
from reports window w as (partition by i)
on conflict (sample_id) do nothing;
