import { id, observation } from "@/contracts";
import { respond, user, jsonBody } from "@/server/auth/http";
import { participantServices } from "@/server/tasks/services";

export function POST(req:Request,ctx:{params:Promise<{id:string}>}) {
  return respond(async()=>{
    const actor=await user(req,true);
    const target=id.parse((await ctx.params).id);
    return participantServices(actor).submitObservation(target,observation.parse(await jsonBody(req)));
  });
}
