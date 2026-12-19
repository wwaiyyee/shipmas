import "server-only";
import { timingSafeEqual } from "node:crypto";
import { processWorkflowEvent } from "../../../../agents/workflow";
import { createDraftResolver } from "../../../../ai/resolve";
import { respond } from "../../../../server/auth/http";
import { ServiceError } from "../../../../server/db/client";
import { leaseTaskEvents, workerServices } from "../../../../server/tasks/services";

type Dependencies = Parameters<typeof createDraftResolver>;

// Resolve dependencies after authentication and before claiming even one event.
// Do not consume retries while the P2 request store is unavailable.
export function workflowHandler(prepare?: () => Promise<Dependencies | null>) {
  return (request: Request) => respond(async () => {
    const key = process.env.INTERNAL_WORKER_SECRET;
    if (!key || key.length < 32) throw new ServiceError("UNAVAILABLE");
    const expected = Buffer.from("Bearer " + key);
    const actual = Buffer.from(request.headers.get("authorization") ?? "");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new ServiceError("UNAUTHENTICATED");
    }
    if (!prepare) throw new ServiceError("UNAVAILABLE");
    const dependencies = await prepare();
    if (!dependencies) {
      // Filter before leasing so disabled inference cannot exhaust request retries.
      const [event] = await leaseTaskEvents();
      if (!event) return { processed: 0, inference: "disabled" };
      await processWorkflowEvent(event, workerServices, async () => {
        throw new ServiceError("UNAVAILABLE");
      });
      return { processed: 1, inference: "disabled" };
    }
    const [store, venues] = dependencies;
    if (!venues.length) throw new ServiceError("UNAVAILABLE");
    const [event] = await workerServices.leaseDueEvents(1);
    if (!event) return { processed: 0 };
    await processWorkflowEvent(event, workerServices, createDraftResolver(store, venues));
    return { processed: 1 };
  });
}
