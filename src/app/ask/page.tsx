import { Suspense } from "react";
import { enabledVenues } from "@/server/db/workflow";
import AskForm from "./AskForm";

import { connection } from "next/server";
async function VenueExample() {
  await connection();
  try {
    const [venue] = await enabledVenues();
    if (venue) return ` Example: How many people are waiting at ${venue.name}?`;
    return " No cafés are currently enabled.";
  } catch {
    console.warn("[RealityCheck] Venue example unavailable");
    return null;
  }
}

export default function Ask() {
  return <AskForm example={<Suspense fallback={null}><VenueExample /></Suspense>} />;
}
