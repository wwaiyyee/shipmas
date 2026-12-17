import { id } from "@/contracts";
import { respond, user } from "@/server/auth/http";
import { board } from "@/server/tasks/board";
import { ServiceError } from "@/server/db/client";

export function GET(req:Request,ctx:{params:Promise<{id:string}>}) {
  return respond(async()=>{
    const target=id.parse((await ctx.params).id);
    const actor=req.headers.has("authorization") ? await user(req) : null;
    const [task]=await board(target,actor);
    if (!task) throw new ServiceError("NOT_FOUND");
    return task;
  });
}
