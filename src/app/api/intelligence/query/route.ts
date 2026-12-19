import { exactFetchQueue } from "@/agents/request";
import { inferenceSettings } from "@/integrations/inference";
import { z } from "zod";
import { isFetchCaller, runIntelligenceQuery } from "@/ai/service";
import { intelligenceQuery, question } from "@/contracts";
import { respond, jsonBody } from "@/server/auth/http";
import { requestOwner } from "@/server/auth/request-owner";
import { rpc, ServiceError } from "@/server/db/client";
import { enabledVenues } from "@/server/db/workflow";

const body = z.union([z.strictObject({question}),intelligenceQuery]);

export function POST(req:Request) {
  return respond(async()=>{
    const start = performance.now();
    const service = isFetchCaller(req);
    let input = body.parse(await jsonBody(req));
    if (service) {
      if (!await rpc("human_rate",{bucket:"fetch-query",ceiling:10},z.boolean()))
        throw new ServiceError("LIMITED");
    } else {
      await requestOwner(req,true);
    }
    const venues = await enabledVenues();
    if (service && "question" in input) {
      const typed = exactFetchQueue(input.question, venues);
      console.info("[Fetch] query mode", typed ? "exact" : "inference");
      if (typed) input = typed;
    }
    if ("question" in input && venues.length) {
      // Owners set the maximum daily inference count. Fail closed without approval.
      const cap = z.coerce.number().int().positive().max(10000).safeParse(inferenceSettings().daily);
      if (!cap.success) {
        console.error("[Intelligence] Invalid or missing query daily limit");
        throw new ServiceError("UNAVAILABLE");
      }
      if (!await rpc("human_query_slot",{daily:cap.data},z.boolean())) throw new ServiceError("LIMITED");
    }
    const result = await runIntelligenceQuery(input,venues);
    return {...result,totalMs:performance.now()-start};
  });
}
