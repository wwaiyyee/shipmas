import "server-only";
import { leaseTaskEvents, workerServices } from "@/server/tasks/services";
import { processWorkflowEvent } from "./workflow";

// Only process persisted task events. The scheduler recovers interruptions and retries.
export async function drainTaskEvents() {
  try {
    for (let i = 0; i < 5; i++) {
      const [event] = await leaseTaskEvents();
      if (!event) return;
      await processWorkflowEvent(event, workerServices, async () => {
        throw new Error("Unexpected request event");
      });
      console.info("Submission worker completed", event.type);
    }
  } catch (error) {
    console.error("Submission worker deferred to scheduler", error instanceof Error ? error.name : "unknown");
  }
}
