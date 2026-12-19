import { inferenceSettings } from "@/integrations/inference";
import { workflowHandler } from "./handler";

import { prepareWorkflow } from "@/server/db/workflow";

export const POST = workflowHandler(async () => {
  console.info("[Worker] Handler entered");

  const settings = inferenceSettings();

  console.info("[Worker] Inference settings", {
    provider: settings.provider,
    enabled: settings.enabled,
    configured: settings.configured,
    daily: settings.daily,
  });

  if (!settings.enabled || !settings.configured) {
    console.info("[Worker] Processing task events only");
    return null;
  }

  console.info("[Worker] Starting prepareWorkflow");

  try {
    const result = await prepareWorkflow();
    console.info("[Worker] prepareWorkflow completed");
    return result;
  } catch (error) {
    console.error("[Worker] prepareWorkflow failed", {
      type: error instanceof Error
        ? error.name
        : "UnknownError",
    });
    throw error;
  }
});
