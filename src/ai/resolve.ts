import "server-only";
import { type TaskDraft, taskDraft, id } from "../contracts";
import { parseRequest, type Venue } from "../agents/request";
import { generateTask } from "../agents/coordination";

type Decision = { kind: "DRAFT"; draft: TaskDraft } | { kind: "CLARIFY" | "REJECT" };

// Private dependency of the worker. P2 owns the durable read and atomic
// first-write-wins operation. A concurrent winner must be returned on conflict.
type Decisions = {
  load(requestId: string): Promise<Decision | { kind: "PENDING"; question: string }>;
  saveOnce(requestId: string, decision: Decision): Promise<Decision>;
};

export function createDraftResolver(store: Decisions, venues: readonly Venue[]) {
  return async (requestId: string) => {
    id.parse(requestId);
    let state = await store.load(requestId);
    if (state.kind === "PENDING") {
      if (!venues.length) throw new Error("No enabled venues");
      const parsed = await parseRequest(state.question, venues);
      if (parsed.kind === "QUEUE_COUNT") {
        const venue = venues.find(v => v.locationId === parsed.query.locationId);
        if (!venue) throw new Error("Venue unavailable");
        const { draft } = await generateTask(venue);
        state = await store.saveOnce(requestId, { kind: "DRAFT", draft });
      } else {
        state = await store.saveOnce(requestId, { kind: parsed.kind });
      }
    }
    if (state.kind === "CLARIFY" || state.kind === "REJECT") return null;
    if (state.kind !== "DRAFT") throw new Error("Invalid decision");
    return taskDraft.parse(state.draft);
  };
}
