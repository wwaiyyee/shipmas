import { z } from "zod";
import { taskDraft } from "@/contracts";
import { respond, user, jsonBody } from "@/server/auth/http";
import { board } from "@/server/tasks/board";
import { participantServices } from "@/server/tasks/services";

export function GET() {
  return respond(()=>board(null,null));
}

export function POST(req:Request) {
  return respond(async()=>{
    const actor=await user(req,true);
    const draft=taskDraft.parse(await jsonBody(req));
    const idempotencyKey=z.string().trim().min(1).max(180).parse(req.headers.get("idempotency-key"));
    return participantServices(actor).createTask({draft,idempotencyKey});
  },201);
}
