import { z } from "zod";
import { taskDraft } from "../contracts";
import { infer } from "../integrations/nebius/client";
import { approvedVenue, type Venue } from "./request";

const wording = z.strictObject({ focus: z.enum(["QUEUE", "COUNTER"]) });

export async function generateTask(input: Venue) {
  const venue = approvedVenue.parse(input);
  const { data, meta } = await infer(
    "Choose COUNTER only for a clearly identified service counter, otherwise QUEUE.",
    { name: venue.name }, wording);
  const target = data.focus === "COUNTER" ? "the service counter queue" : "the queue";
  return { meta, draft: taskDraft.parse({
    taskType: "QUEUE_COUNT", locationId: venue.locationId,
    title: "Report the current queue count",
    instructions: "At " + venue.name + ", count people waiting in " + target +
      " from a safe public spot. Submit only the total. Do not photograph or identify anyone.",
  }) };
}
