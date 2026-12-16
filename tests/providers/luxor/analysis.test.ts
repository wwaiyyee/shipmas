import { expect,test } from "vitest";
import fc from "fast-check";
import { prepare,runSandboxAnalysis } from "../../../src/integrations/luxor/analysis";

const now=Date.UTC(2026,11,17);
const row=(count:number,age=0)=>({count,observedAt:new Date(now-age).toISOString()});

test("reject private fields, command-like inputs, future and fully stale records before execution",()=>{
  for (const extra of [{note:"hidden"},{command:"test"},{count:"1;exit"}]) {
    expect(()=>prepare([row(1),{...row(2),...extra}],now)).toThrow();
  }
  expect(()=>prepare([row(1),row(2,-30001)],now)).toThrow();
  expect(()=>prepare([row(1,900001),row(2,900001)],now)).toThrow();
});

test("changing a sandbox median can never pass validation",()=>{
  fc.assert(fc.property(fc.integer({min:0,max:10000}),fc.integer({min:0,max:10000}),(a,b)=>{
    const {validate}=prepare([row(a),row(b)],now);
    const spread=Math.abs(a-b);
    const value={count:2,min:Math.min(a,b),max:Math.max(a,b),median:(a+b)/2,
      spread,fresh:true,verdict:spread<=2?"CONSISTENT":"CONTRADICTORY"};
    expect(validate(JSON.stringify(value)).median).toBe((a+b)/2);
    expect(()=>validate(JSON.stringify({...value,median:value.median+1}))).toThrow();
  }));
});

test.runIf(process.env.SHIPMAS_LIVE_LUXOR==="1")("live synthetic Luxor v1 analysis",async()=>{
  const observedAt=new Date().toISOString();
  const result=await runSandboxAnalysis({idempotencyKey:crypto.randomUUID(),
    reports:[8,11,9].map(count=>({count,observedAt}))});
  if (result.status!=="COMPLETED") throw new Error("No completed execution");
  console.log("Synthetic Luxor v1",result.executionRef,result.durationMs,result.report.verdict,result.report.median);
  expect(result.report).toMatchObject({verdict:"CONTRADICTORY",median:9,spread:3,
    contributorCount:3,fresh:true,physicalPresenceVerified:false});
},95000);
