import { expect, test } from "@playwright/test";

test.use({launchOptions:process.env.SHIPMAS_BROWSER_CHANNEL ?
  {channel:process.env.SHIPMAS_BROWSER_CHANNEL}:{}});
for (const width of [390,1280]) {
  test("anonymous navigation and empty board at "+width, async ({page})=>{
    await page.setViewportSize({width,height:844});
    await page.route("**/api/tasks",route=>route.fulfill({json:{data:[]}}));
    await page.goto("/");
    await expect(page.getByRole("heading",{name:/How long/})).toBeVisible();
    await page.getByRole("link",{name:/SideQuest/}).click();
    await expect(page.getByText("No open tasks")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("link",{name:/Request a queue check/}).click();
    await expect(page.getByRole("heading",{name:"RealityCheck"})).toBeVisible();
  });
}

test("profile access requires authentication",async({request})=>{
  expect((await request.get("/api/participant")).status()).toBe(401);
  expect((await request.post("/api/participant",{data:{adult:true,consent:true}})).status()).toBe(401);
});

test("synthetic participant signs in, consents, claims and submits a zero count",async({page})=>{
  let consent=false,claimed=false,submitted=false,finalized=false;
  const taskId="94f7854c-2fbf-48a2-90a6-b00534457d2a";
  const item={taskId,title:"Synthetic test",venue:"Test café",instructions:"Count the queue",
    remaining:2,expiresAt:new Date(Date.now()+240000).toISOString()};
  await page.route("**/auth/v1/**",route=>route.fulfill({json:{
    access_token:"synthetic",refresh_token:"fixture",expires_in:3600,token_type:"bearer",
    user:{id:taskId,email:"fixture@example.invalid",aud:"authenticated",app_metadata:{},user_metadata:{}},
  }}));
  await page.route("**/api/**",async route=>{
    const req=route.request();
    const path=new URL(req.url()).pathname;
    let data:unknown;
    if(path==="/api/tasks")data=finalized?[]:[item];
    else if(path==="/api/participant"){
      if(req.method()==="POST")consent=req.postDataJSON().adult && req.postDataJSON().consent;
      data={consent,operator:false,venues:[],pending:submitted&&!finalized?[taskId]:[],
        claims:claimed&&!submitted?[{taskId,assignmentId:taskId}]:[]};
    }else if(path==="/api/rewards")data=finalized?[{points:3}]:[];
    else if(path.endsWith("/claim")){
      claimed=consent;
      data={assignmentId:taskId};
    }else if(path.endsWith("/submit")){
      submitted=claimed && req.postDataJSON().count===0;
      data={submissionId:taskId};
    }else data=item;
    await route.fulfill({json:{data}});
  });
  await page.goto("/join");
  await page.getByLabel("Email").fill("fixture@example.invalid");
  await page.getByLabel("Password").fill("fixture-only");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"Agree and participate"}).click();
  await page.getByRole("button",{name:"Claim task"}).click();
  await page.getByLabel("People in line now").fill("0");
  await page.getByRole("button",{name:"Submit count"}).click();
  await expect(page.getByText("Report submitted.",{exact:false})).toBeVisible();
  expect(submitted).toBe(true);
  await expect(page.getByText(/3 points pending/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Claim task"})).toHaveCount(0);
  finalized=true;
  await expect(page.getByText("3 demo points")).toBeVisible({timeout:10000});
});

test("opt-in hosted board returns a public array",async({request})=>{
  test.skip(process.env.SHIPMAS_HOSTED_BOARD!=="1","Requires configured development Supabase");
  const response=await request.get("/api/tasks");
  expect(response.status()).toBe(200);
  expect(Array.isArray((await response.json()).data)).toBe(true);
});

for(const [status,code,message] of [
  [429,"over_email_send_rate_limit","Email limit reached"],
  [429,"over_request_rate_limit","Too many attempts"],
  [403,"email_address_not_authorized","Email delivery is restricted"],
  [500,"unexpected_failure","Registration is temporarily unavailable"],
] as const){
  test("registration explains "+code,async({page})=>{
    await page.route("**/api/tasks",route=>route.fulfill({json:{data:[]}}));
    await page.route("**/auth/v1/signup**",route=>route.fulfill({
      status,headers:{"X-Supabase-Api-Version":"2024-01-01"},
      json:{code:status,error_code:code,msg:"Provider detail"},
    }));
    await page.goto("/join");
    await page.getByRole("button",{name:"Create account"}).click();
    await page.getByLabel("Email").fill("fixture@example.invalid");
    await page.getByLabel("Password").fill("example-only-123");
    await page.getByRole("button",{name:"Register",exact:true}).click();
    await expect(page.getByText(message,{exact:false})).toBeVisible();
  });
}
