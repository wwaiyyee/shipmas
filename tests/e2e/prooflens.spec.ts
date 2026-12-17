import { test,expect } from "@playwright/test";

test.use({launchOptions:process.env.SHIPMAS_BROWSER_CHANNEL ?
  {channel:process.env.SHIPMAS_BROWSER_CHANNEL}:{}});
test("P1 page accepts a completed synthetic deep report after polling",async({page})=>{
  const jobId=crypto.randomUUID();
  const observedAt=new Date().toISOString();
  await page.route("**/api/assessments/deep",route=>route.fulfill({
    status:202,json:{data:{status:"PENDING",jobId}},
  }));
  await page.route("**/api/assessments/deep/"+jobId,route=>route.fulfill({json:{data:{
    status:"COMPLETED",executionRef:"test-only",durationMs:123,
    report:{verdict:"CONSISTENT",min:8,max:10,contributorCount:2,
      observedAt:[observedAt,observedAt],limitations:["Test fixture"],physicalPresenceVerified:false,
      median:9,spread:2,fresh:true},
  }}}));
  await page.goto("/check");
  for (const i of [0,1]) {
    await page.locator("#count-"+i).fill(String(8+i*2));
    await page.locator("#time-"+i).fill(observedAt);
  }
  await page.getByRole("button",{name:/Run deep analysis/}).click();
  await expect(page.getByText("Luxor Deep Analysis: COMPLETED")).toBeVisible({timeout:10000});
  await expect(page.getByText(/Median: 9/)).toBeVisible();
});
test("ProofLens public navigation and invalid input",async({page,request})=>{
  await page.goto("/");
  await page.getByRole("link",{name:/ProofLens/}).click();
  await expect(page.getByRole("heading",{name:"ProofLens"})).toBeVisible();
  const invalid=await request.post("/api/assessments",{data:{reports:[]}});
  expect(invalid.status()).toBe(400);
  const missing=await request.get("/api/assessments/deep/"+crypto.randomUUID());
  expect(missing.status()).toBe(404);
});

test("standalone browser assessment with real rate limits",async({page})=>{
  test.skip(process.env.SHIPMAS_HOSTED_BOARD!=="1","Requires Supabase");
  await page.goto("/check");
  for (const i of [0,1]) {
    await page.locator("#count-"+i).fill(String(i*3));
    await page.locator("#time-"+i).fill(new Date().toISOString());
  }
  const result=page.waitForResponse(r=>r.url().endsWith("/api/assessments"));
  await page.getByRole("button",{name:"Assess evidence"}).click();
  expect((await result).status()).toBe(200);
  await expect(page.getByText("Deterministic Assessment: CONTRADICTORY")).toBeVisible({timeout:20000});
});
