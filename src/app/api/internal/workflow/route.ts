import { workflowHandler } from "./handler";

import { prepareWorkflow } from "@/server/db/workflow";

export const POST = workflowHandler(prepareWorkflow);
