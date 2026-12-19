-- Internal review only. No browser access, eligibility changes or reward decisions.
create schema if not exists human_review;
revoke all on schema human_review from public, anon, authenticated;
create view human_review.contributor_signals with (security_invoker=true) as
with reports as (
  select a.user_id, a.task_id, s.count as amount, s.received_at,
         s.received_at-a.claimed_at as elapsed
  from public.assignments a
  join public.submissions s on s.assignment_id=a.id
  join public.reward_ledger l on l.submission_id=s.id and l.participant_id=a.user_id
  join public.profiles p on p.id=a.user_id and p.consent_at is not null
  where a.state='SUBMITTED' and s.received_at>=now()-interval '30 days'
), peers as (
  select r.*, q.user_id as peer, q.amount as peer_amount, abs(r.amount-q.amount) as gap,
         count(*) over (partition by r.user_id,q.user_id) as shared
  from reports r left join reports q on q.task_id=r.task_id and q.user_id<>r.user_id
), observations as (
  select user_id,task_id,amount,received_at,elapsed,count(peer) as others,
         min(gap) as nearest,max(peer_amount)-min(peer_amount) as peer_spread,max(shared) as paired,
         count(*) over(partition by user_id,amount) as repetitions
  from peers group by user_id,task_id,amount,received_at,elapsed
), totals as (
  select user_id,count(*) as reports,
         count(*) filter(where others>0) as compared,
         count(*) filter(where nearest<=2) as corroborated,
         count(*) filter(where others=2 and nearest>2 and peer_spread<=2) as isolated,
         count(*) filter(where elapsed>=interval '0 seconds' and elapsed<interval '2 seconds') as rapid,
         max(repetitions) as repeated,max(paired) as paired,
         count(*) filter(where received_at>=now()-interval '24 hours') as last_day
  from observations o group by user_id
)
select user_id,reports,compared,corroborated,isolated,last_day,
       case when compared>=5 then round(100.0*corroborated/compared,1) end as agreement_pct,
       array_remove(array[
         case when isolated>=3 then 'REPEATED_OUTLIER' end,
         case when rapid>=3 then 'FAST_SUBMISSIONS' end,
         case when repeated>=5 and repeated*5>=reports*4 then 'REPEATED_COUNT' end,
         case when paired>=5 and paired*5>=reports*4 then 'REPEATED_PAIR' end,
         case when last_day>=10 then 'HIGH_VOLUME' end
       ],null) as review_flags
from totals;
revoke all on human_review.contributor_signals from public,anon,authenticated;
