import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

export class ServiceError extends Error {
  constructor(readonly code: "INVALID" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" |
    "CONFLICT" | "LIMITED" | "UNAVAILABLE") { super(code); }
}

export function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ServiceError("UNAVAILABLE");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store",
      signal: AbortSignal.timeout(5000) }) },
  });
}

export async function rpc<T>(name: string, params: Record<string, unknown>, schema: z.ZodType<T>) {
  const { data, error } = await database().rpc(name, params);
  if (error) {
    const code = z.enum(["INVALID","FORBIDDEN","NOT_FOUND","CONFLICT","LIMITED"]).safeParse(error.message);
    throw new ServiceError(code.success ? code.data : "UNAVAILABLE");
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new ServiceError("UNAVAILABLE");
  return result.data;
}
