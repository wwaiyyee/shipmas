// Disposable local PostgreSQL only. The database must contain the auth.users stub.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

if (process.env.PGHOST !== "127.0.0.1" || process.argv[2] !== "--disposable") {
  throw new Error("Requires an explicitly disposable loopback database");
}
const run = promisify(execFile);
async function sql(query: string) {
  const result = await run("psql", ["-XAtq", "-v", "ON_ERROR_STOP=1", "-c", query]);
  return result.stdout.trim();
}
const users = Array.from({ length: 9 }, () => randomUUID());
const site = randomUUID();
const ids = users.map(id => "('" + id + "'::uuid)").join(",");
const task = await sql(`
  insert into auth.users(id) values ${ids};
  insert into profiles(id,role,consent_at)
    select id,case when id='${users[0]}' then 'operator' else 'participant' end,now()
    from (values ${ids}) as participants(id);
  insert into venues(id,name,enabled) values('${site}','${site}',true);
  set role service_role;
  select human_create('${users[0]}',null,'${site}','Test','Count','race')->>'taskId';
`);
assert.match(task, /^[0-9a-f-]{36}$/);
const claims = await Promise.allSettled(users.slice(1).map(user =>
  sql(`set role service_role; select human_claim('${user}','${task}');`)));
for (const claim of claims) {
  if (claim.status === "rejected") assert.match(claim.reason.stderr, /CONFLICT/);
}
assert.equal(claims.filter(c => c.status === "fulfilled").length, 2);
assert.equal(await sql(`select count(distinct user_id) from assignments where task_id='${task}'`), "2");
console.log("8 concurrent applicants, 2 unique claims, 6 conflicts");

// Race duplicate submissions and finalizers against the same two winning claims.
const winners = claims.flatMap((claim, i) => claim.status === "fulfilled"
  ? [{ actor: users[i + 1], assignment: claim.value }] : []);
await Promise.all(winners.map(async ({actor, assignment}, count) => {
  const attempts = await Promise.allSettled(Array.from({length: 4}, () =>
    sql(`set role service_role; select human_submit('${actor}','${task}','${assignment}',${count},clock_timestamp(),null);`)));
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  for (const a of attempts) if (a.status === "rejected") assert.match(a.reason.stderr, /CONFLICT/);
}));
const payouts = `select count(*),count(distinct participant_id),sum(points),
  bool_and(participant_id=a.user_id and points=3)
  from reward_ledger r join submissions s on r.submission_id=s.id
  join assignments a on a.id=s.assignment_id where a.task_id='${task}'`;
assert.equal(await sql(payouts), "0|0||");
const results = await Promise.all(Array.from({length: 8}, () =>
  sql(`set role service_role; select human_assess('${task}',false);`)));
assert.equal(new Set(results).size, 1);
assert.equal(JSON.parse(results[0]).verdict, "CONSISTENT");
assert.equal(await sql(payouts), "2|2|6|t");
assert.equal(await sql(`select count(*) from assessments where task_id='${task}'`), "1");
assert.equal(await sql(`set role service_role; select human_latest('${site}')->>'taskId'`), task);
console.log("8 submission attempts, 8 finalizations, 1 result, exactly 3 points per contributor");
