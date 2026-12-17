import { createHash, randomBytes } from "node:crypto";

export const guestCookie = {
  name: "__Host-human-guest", path: "/", httpOnly: true,
  secure: true, sameSite: "strict",
} as const;

export function guestDigest(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  if (Buffer.from(value, "base64url").toString("base64url") !== value) return null;
  return createHash("sha256").update(value).digest("hex");
}

export function issueGuest() {
  const value = randomBytes(32).toString("base64url");
  const digest = guestDigest(value);
  if (!digest) throw new Error("Invalid generated session");
  return { cookie: { ...guestCookie, value }, digest };
}

export function ownsGuestResource(value: string | undefined, stored: string | null) {
  return !!stored && guestDigest(value) === stored;
}

// Supply the trusted application origin from deployment configuration.
export function allowsBrowserMutation(headers: Headers, origin: string) {
  const target = new URL(origin);
  // Next normalizes 127.0.0.1 to localhost. Require the exact host and port
  // the browser actually used, even when both hosts resolve to loopback.
  const host = headers.get("host");
  if (host && ["localhost","127.0.0.1"].includes(target.hostname) &&
      /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    const local = new URL(target.protocol + "//" + host);
    if (local.port !== target.port) return false;
    target.hostname = local.hostname;
  }
  return headers.get("origin") === target.origin &&
    headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}
