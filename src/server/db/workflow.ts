import { inferenceSettings } from "@/integrations/inference";
import "server-only";
import { z } from "zod";
import { approvedVenue } from "@/agents/request";
import type { createDraftResolver } from "@/ai/resolve";
import { id, question, taskDraft } from "@/contracts";
import { database, rpc, ServiceError } from "./client";

const decision = z.union([
  z.strictObject({ kind: z.literal("DRAFT"), draft: taskDraft }),
  z.strictObject({ kind: z.enum(["CLARIFY","REJECT"]) }),
]);
const current = z.union([decision, z.strictObject({kind:z.literal("PENDING"),question})]);

export async function enabledVenues() {
  const {data,error} = await database().from("venues")
    .select("locationId:id,name,aliases").eq("enabled",true).order("name");
  const result = z.array(approvedVenue).safeParse(data);
  if (error || !result.success) throw new ServiceError("UNAVAILABLE");
  return result.data;
}

type Dependencies = Parameters<typeof createDraftResolver>;
export async function prepareWorkflow(): Promise<Dependencies> {
  if (!inferenceSettings().configured)
    throw new ServiceError("UNAVAILABLE");
  const venues = await enabledVenues();
  const {error} = await database().from("requests").select("draft_decision",{head:true}).limit(1);
  if (error) throw new ServiceError("UNAVAILABLE");
  return [{
    load: target => rpc("human_decision",{target:id.parse(target),choice:null},current),
    saveOnce: (target,choice) => rpc("human_decision",{
      target:id.parse(target),choice:decision.parse(choice),
    },decision),
  },venues];
}
