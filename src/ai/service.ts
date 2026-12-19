import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { intelligenceQuery, question } from "../contracts";
import { approvedVenue, type Venue } from "../agents/request";
import { findLatestEligibleEvidence } from "../server/tasks/services";
import { ServiceError } from "../server/db/client";
import { queryIntelligence } from "./query";

const body = z.union([z.strictObject({ question }), intelligenceQuery]);

// The route must still rate-limit both public and authenticated callers.
export function isFetchCaller(request: Request): boolean {
  const auth = request.headers.get("authorization");
  if (auth === null) return false;
  const key = process.env.FETCH_BACKEND_SECRET?.trim();
  if (!key || key.length < 32) throw new ServiceError("UNAVAILABLE");
  const received = Buffer.from(auth);
  const expected = Buffer.from("Bearer " + key);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new ServiceError("UNAUTHENTICATED");
  }
  return true;
}

// P2 passes enabled venues from the server, never from the request body.
export async function runIntelligenceQuery(input: unknown, enabled: readonly Venue[]) {
  const parsed = body.parse(input);
  const venues = z.array(approvedVenue).safeParse(enabled);
  if (!venues.success || !venues.data.length) throw new ServiceError("UNAVAILABLE");
  return queryIntelligence("question" in parsed ? parsed.question : parsed,
    venues.data, findLatestEligibleEvidence);
}
