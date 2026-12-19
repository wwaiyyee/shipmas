import { inferenceSettings } from "@/integrations/inference";
import { workflowHandler } from "./handler";

import { prepareWorkflow } from "@/server/db/workflow";

export const POST = workflowHandler(async () => {
  // Don't consume pending requests or their retry budget without inference approval.
  const settings = inferenceSettings();
  if (!settings.enabled || !settings.configured) return null;
  return prepareWorkflow();
});
