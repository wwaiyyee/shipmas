import { inferenceSettings } from "@/integrations/inference";
import { workflowHandler } from "./handler";

import { prepareWorkflow } from "@/server/db/workflow";
import { ServiceError } from "@/server/db/client";

export const POST = workflowHandler(async () => {
  // Don't consume pending requests or their retry budget without inference approval.
  if (!inferenceSettings().enabled) throw new ServiceError("UNAVAILABLE");
  return prepareWorkflow();
});
