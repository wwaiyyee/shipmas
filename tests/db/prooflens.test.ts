import { expect, test, vi, beforeEach } from "vitest";
import { POST as assess } from "@/app/api/assessments/route";
import { POST as deep } from "@/app/api/assessments/deep/route";
import { GET } from "@/app/api/assessments/deep/[id]/route";
import { database,rpc } from "@/server/db/client";
import { after } from "next/server";

vi.mock("server-only",()=>({}));
vi.mock("next/server",()=>({after:vi.fn()}));
vi.mock("@/server/auth/request-owner",()=>({
  requestOwner:async()=>({actor:null,digest:"a".repeat(64)}),
}));
vi.mock("@/server/db/client",async original=>({
  ...await original<typeof import("@/server/db/client")>(),rpc:vi.fn(),database:vi.fn(),
}));

const jobId=crypto.randomUUID();
function post(counts:number[],age=0){
  return new Request("https://example.org/api/assessments",{
    method:"POST",headers:{"Idempotency-Key":jobId},
    body:JSON.stringify({reports:counts.map(count=>({count,observedAt:new Date(Date.now()-age).toISOString()}))}),
  });
}
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv("LUXOR_DAILY_JOB_LIMIT","2");
  vi.stubEnv("LUXOR_API_KEY","test-only");
});

test("standalone evidence cannot become task evidence",async()=>{
  const res=await assess(post([0,2]));
  expect((await res.json()).data.assessment).toMatchObject({
    verdict:"CONSISTENT",min:0,max:2,physicalPresenceVerified:false,
  });
  expect(database).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

test("stale evidence is insufficient and cannot trigger a paid job",async()=>{
  const old=901000;
  expect((await (await assess(post([4,5],old))).json()).data.assessment.verdict).toBe("INSUFFICIENT");
  expect((await deep(post([4,5],old))).status).toBe(400);
  expect((await deep(post([1,-1]))).status).toBe(400);
  expect(after).not.toHaveBeenCalled();
});

test("without a budget there is no paid execution",async()=>{
  vi.stubEnv("LUXOR_DAILY_JOB_LIMIT","");
  expect((await deep(post([1,2]))).status).toBe(503);
  expect(after).not.toHaveBeenCalled();
});

test("only the winner launches a background job",async()=>{
  vi.mocked(rpc).mockResolvedValueOnce({jobId,launch:true}).mockResolvedValueOnce({jobId,launch:false});
  const req=post([1,2]);
  expect((await deep(req.clone())).status).toBe(202);
  expect((await (await deep(req)).json()).data.jobId).toBe(jobId);
  expect(after).toHaveBeenCalledOnce();
});

test("guest job reads are scoped to the hashed cookie",async()=>{
  const query={from:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValue({data:null,error:null})};
  vi.mocked(database).mockReturnValue(query as unknown as ReturnType<typeof database>);
  expect((await GET(new Request("https://example.org"),{params:Promise.resolve({id:jobId})})).status).toBe(404);
  expect(query.eq).toHaveBeenCalledWith("guest_hash","a".repeat(64));
});
