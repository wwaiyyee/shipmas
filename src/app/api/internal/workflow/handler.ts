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
export function workflowHandler(
  prepare?: () => Promise<Dependencies | null>
) {
  return (request: Request) =>
    respond(async () => {
      let stage = "initialization";

      try {
        console.info("[WORKER_DEBUG] Worker request received");

        // 1. Check runtime environment configuration.
        const key = process.env.INTERNAL_WORKER_SECRET;

        console.info("[WORKER_DEBUG] Runtime configuration", {
          workerSecretConfigured: Boolean(key),
          workerSecretLengthValid: Boolean(
            key && key.length >= 32
          ),
          aiProvider: process.env.AI_PROVIDER ?? "gemini",
          geminiWorkerEnabled:
            process.env.GEMINI_WORKER_ENABLED === "true",
          geminiKeyConfigured: Boolean(
            process.env.GEMINI_API_KEY?.trim()
          ),
          nebiusWorkerEnabled:
            process.env.NEBIUS_WORKER_ENABLED === "true",
          supabaseUrlConfigured: Boolean(
            process.env.NEXT_PUBLIC_SUPABASE_URL
          ),
          supabaseServiceRoleConfigured: Boolean(
            process.env.SUPABASE_SERVICE_ROLE_KEY
          ),
        });

        // 2. Validate worker secret configuration.
        stage = "secret_validation";

        if (!key || key.length < 32) {
          console.error(
            "[WORKER_DEBUG] Worker secret missing or invalid"
          );

          throw new ServiceError("UNAVAILABLE");
        }

        // 3. Authenticate the incoming request.
        stage = "authentication";

        const expected = Buffer.from("Bearer " + key);
        const actual = Buffer.from(
          request.headers.get("authorization") ?? ""
        );

        if (
          actual.length !== expected.length ||
          !timingSafeEqual(actual, expected)
        ) {
          console.error(
            "[WORKER_DEBUG] Authentication failed"
          );

          throw new ServiceError("UNAUTHENTICATED");
        }

        console.info(
          "[WORKER_DEBUG] Authentication passed"
        );

        // 4. Verify dependency preparation function.
        stage = "prepare_validation";

        if (!prepare) {
          console.error(
            "[WORKER_DEBUG] Prepare function unavailable"
          );

          throw new ServiceError("UNAVAILABLE");
        }

        // 5. Prepare inference and database dependencies.
        stage = "dependency_preparation";

        console.info(
          "[WORKER_DEBUG] Preparing dependencies"
        );

        const dependencies = await prepare();
        if (!dependencies) {
          stage = "task_event_leasing";
          const [event] = await leaseTaskEvents();
          if (!event) return { processed: 0, inference: "disabled" };
          stage = "task_event_processing";
          await processWorkflowEvent(event, workerServices, async () => {
            throw new ServiceError("UNAVAILABLE");
          });
          return { processed: 1, inference: "disabled" };
        }
        const [store, venues] = dependencies;

        console.info(
          "[WORKER_DEBUG] Dependencies prepared",
          {
            venueCount: venues.length,
          }
        );

        // 6. Validate enabled venues.
        stage = "venue_validation";

        if (!venues.length) {
          console.error(
            "[WORKER_DEBUG] No enabled venues found"
          );

          throw new ServiceError("UNAVAILABLE");
        }

        // 7. Lease the next pending workflow event.
        stage = "event_leasing";

        console.info(
          "[WORKER_DEBUG] Leasing pending events"
        );

        const [event] =
          await workerServices.leaseDueEvents(1);

        if (!event) {
          console.info(
            "[WORKER_DEBUG] No pending events"
          );

          return { processed: 0 };
        }

        console.info(
          "[WORKER_DEBUG] Event leased successfully"
        );

        // 8. Process the workflow event.
        stage = "event_processing";

        console.info(
          "[WORKER_DEBUG] Processing workflow event"
        );

        await processWorkflowEvent(
          event,
          workerServices,
          createDraftResolver(store, venues)
        );

        console.info(
          "[WORKER_DEBUG] Event processed successfully"
        );

        return { processed: 1 };
      } catch (error) {
        console.error("[WORKER_DEBUG] Workflow failed", {
          stage,
          errorType:
            error instanceof Error
              ? error.name
              : "UnknownError",
          errorCode:
            error instanceof ServiceError
              ? error.code
              : "UNKNOWN",
        });

        // Preserve the original error handling behavior.
        throw error;
      }
    });
}
