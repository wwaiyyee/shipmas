import fc from "fast-check";
import { expect, test } from "vitest";
import { allowsBrowserMutation, guestDigest, issueGuest, ownsGuestResource } from "../../src/server/auth/guest";

test("only the original cookie can read a guest resource", () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 42 }), index => {
    const { cookie, digest } = issueGuest();
    const other = issueGuest();
    const edited = cookie.value.slice(0, index) + (cookie.value[index] === "A" ? "B" : "A") +
      cookie.value.slice(index + 1);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(ownsGuestResource(cookie.value, digest)).toBe(true);
    expect(ownsGuestResource(edited, digest)).toBe(false);
    expect(ownsGuestResource(other.cookie.value, digest)).toBe(false);
    expect(ownsGuestResource(undefined, null)).toBe(false);
    expect(guestDigest(cookie.value + "=")).toBeNull();
  }));
});

test("browser mutations require same origin and JSON", () => {
  const origin = "https://app.example";
  const headers = new Headers({ origin, "content-type": "application/json; charset=utf-8" });
  expect(allowsBrowserMutation(headers, origin)).toBe(true);
  headers.set("origin", origin + ".example");
  expect(allowsBrowserMutation(headers, origin)).toBe(false);
  headers.delete("origin");
  expect(allowsBrowserMutation(headers, origin)).toBe(false);
  headers.set("origin", origin);
  headers.set("content-type", "text/plain");
  expect(allowsBrowserMutation(headers, origin)).toBe(false);
});
test("loopback normalization still requires the exact browser host and port",()=>{
  fc.assert(fc.property(fc.integer({min:1024,max:65000}),port=>{
    const url="http://localhost:"+port;
    const host="127.0.0.1:"+port;
    const headers=new Headers({host,origin:"http://"+host,"content-type":"application/json"});
    expect(allowsBrowserMutation(headers,url)).toBe(true);
    headers.set("origin",url);
    expect(allowsBrowserMutation(headers,url)).toBe(false);
    headers.set("origin","http://127.0.0.1:"+(port+1));
    expect(allowsBrowserMutation(headers,url)).toBe(false);
  }));
});
