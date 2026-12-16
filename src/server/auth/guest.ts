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
  return headers.get("origin") === new URL(origin).origin &&
    headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}
