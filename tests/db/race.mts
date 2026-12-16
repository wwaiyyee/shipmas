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
