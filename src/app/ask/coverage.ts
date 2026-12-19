import "server-only";
import { connection } from "next/server";
import { enabledVenues } from "@/server/db/workflow";

export async function coveredCafes() {
  await connection();
  try {
    return (await enabledVenues()).map(({ name }) => name);
  } catch {
    console.warn("[RealityCheck] Venue list unavailable");
    return null;
  }
}
