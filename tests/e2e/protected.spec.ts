import { expect,test } from "@playwright/test";

const task="/api/tasks/1356443a-122d-4a13-990d-1ee87e7fa6ff";
test("request status stays private without a guest cookie",async ({request})=>{
  const response=await request.get(task.replace("/tasks/","/requests/"));
  expect(response.status()).toBe(404);
});

test("guest work cannot be queued cross-site",async ({request})=>{
  const response=await request.post("/api/requests",{data:{question:"fixture"},
    headers:{origin:"https://example.org","idempotency-key":"synthetic-test"}});
  expect(response.status()).toBe(403);
});
for (const path of ["/api/tasks",task+"/claim",task+"/submit","/api/rewards"]) {
  test("anonymous access denied for private operation "+path,async ({request})=>{
    const response=await request.fetch(path,{method:path==="/api/rewards"?"GET":"POST"});
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHENTICATED");
    expect(response.headers()["cache-control"]).toContain("no-store");
  });
}

test("cross-site claim fails before auth or database access",async ({request})=>{
  const response=await request.post(task+"/claim",{data:{},
    headers:{origin:"https://example.org",authorization:"Bearer synthetic-test"}});
  expect(response.status()).toBe(403);
});

test("malformed task ID is rejected without exposing internals",async ({request})=>{
  const response=await request.get("/api/tasks/invalid");
  expect(response.status()).toBe(400);
  expect(Object.keys((await response.json()).error).sort()).toEqual(["code","message","requestId"]);
});
