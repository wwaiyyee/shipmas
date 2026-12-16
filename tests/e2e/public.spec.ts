import { expect, test } from "@playwright/test";

for (const path of ["/", "/api/health"]) {
  test("anonymous GET " + path + " resolves without redirect", async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    if (path === "/api/health") {
      expect(await response.json()).toEqual({ data: { status: "ok" } });
    } else {
      expect(await response.text()).toContain("The Human API");
    }
  });
}
