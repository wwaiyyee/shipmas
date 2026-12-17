import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/intelligence/query/route";
import { assignmentId as locationId } from "@/contracts/fixtures.test-data";
import { requestOwner } from "@/server/auth/request-owner";
import { rpc } from "@/server/db/client";

vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/request-owner",()=>({requestOwner:vi.fn()}));
vi.mock("@/server/db/workflow",()=>({enabledVenues:async()=>[{locationId,name:"Fixture",aliases:[]}]}));
vi.mock("@/server/db/client",async importOriginal=>({
  ...await importOriginal<typeof import("@/server/db/client")>(), rpc:vi.fn(),
}));

function query(body:unknown) {
  return POST(new Request("https://example.org/api/intelligence/query",{
    method:"POST",body:JSON.stringify(body),
  }));
}

it("runs typed queries through P1 and P2 without inventing observations",async()=>{
  vi.mocked(rpc).mockResolvedValueOnce(null);
  const response=await query({locationId,observationType:"QUEUE_COUNT"});
  expect(requestOwner).toHaveBeenCalledOnce();
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({
    kind:"RESULT",provenance:"NO_ELIGIBLE_TASK",assessment:{verdict:"INSUFFICIENT",contributorCount:0},
  });
});

it("rejects a caller supplying its own list of venues",async()=>{
  expect((await query({question:"Queue?",venues:[]})).status).toBe(400);
});
