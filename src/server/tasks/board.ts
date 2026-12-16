import { z } from "zod";
import { id } from "../../contracts";
import { rpc } from "../db/client";

const item=z.strictObject({
  taskId:id,title:z.string().max(120),instructions:z.string().max(500),locationId:id,
  venue:z.string(),expiresAt:z.iso.datetime({offset:true}),state:z.enum([
    "OPEN","COLLECTING","ASSESSING","COMPLETED","EXPIRED","FAILED","CANCELLED"
  ]),remaining:z.int().min(0).max(3),
  ownAssignment:z.strictObject({assignmentId:id,state:z.enum(["CLAIMED","SUBMITTED","EXPIRED","CANCELLED"])}).nullable(),
});
export function board(target:string|null,actor:string|null) {
  return rpc("human_board",{target,actor},z.array(item).max(100));
}
