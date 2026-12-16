import { z } from "zod";
import { id, question } from "@/contracts";
import { respond, jsonBody } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { rpc } from "@/server/db/client";

export function POST(req:Request) {
  return respond(async()=>{
    const {question:body}=z.strictObject({question}).parse(await jsonBody(req));
    const token=z.string().trim().min(1).max(180).parse(req.headers.get("idempotency-key"));
    const owner=await requestOwner(req,true);
    const requestId=await rpc("human_request",{...owner,body,token},id);
    return {requestId};
  },202);
}
