import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { rpc, ServiceError } from "../db/client";
import { allowsBrowserMutation, guestCookie, guestDigest, issueGuest } from "./guest";
import { user } from "./http";

export async function requestOwner(req:Request, write=false) {
  if (write && !allowsBrowserMutation(req.headers,req.url)) throw new ServiceError("FORBIDDEN");
  const authenticated=req.headers.has("authorization");
  const actor=authenticated ? await user(req,write) : null;
  const jar=await cookies();
  let digest=actor ? null : guestDigest(jar.get(guestCookie.name)?.value);
  if (!actor && !digest) {
    if (!write) throw new ServiceError("NOT_FOUND");
    const issued=issueGuest();
    digest=issued.digest;
    jar.set(issued.cookie);
  }
  if (write) {
    // Only trust a managed edge header on Vercel. Other hosts share one conservative bucket.
    const ip=process.env.VERCEL==="1" ? req.headers.get("x-vercel-forwarded-for") : null;
    const ipKey=createHash("sha256").update(ip && isIP(ip) ? ip : "shared").digest("hex");
    for (const bucket of ["request-ip:"+ipKey,"request-owner:"+(actor??digest)]) {
      if (!await rpc("human_rate",{bucket,ceiling:5},z.boolean())) throw new ServiceError("LIMITED");
    }
  }
  return {actor,digest};
}
