import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 800 },
  launchOptions: { channel: process.env.SHIPMAS_BROWSER_CHANNEL } });
for (const [verdict, min, max, age, expected] of [
  ["CONSISTENT", 6, 7, 10, "6–7 people"],
  ["CONTRADICTORY", 6, 12, 10, "Reports disagree"],
  ["INSUFFICIENT", 6, 6, 10, "Too few recent reports"],
  ["CONSISTENT", 6, 7, 901, "Reports expired"],
] as const) {
  test("synthetic queue card " + verdict + " age " + age, async ({ page }) => {
    const question = "Queue at 103 Coffee @ Sri Petaling?";
    const contributorCount = verdict === "INSUFFICIENT" ? 1 : 2;
    await page.route("**/api/intelligence/query", route => route.fulfill({json:{data:{
      kind:"RESULT", totalMs:10, assessment:{ verdict, min, max, contributorCount,
        observedAt: Array(contributorCount).fill(new Date(Date.now()-age*1000).toISOString()),
        limitations:["Self-reported."], physicalPresenceVerified:false },
    }}}));
    await page.route("**/api/requests", route => route.fulfill({json:{data:{
      requestId:"94f7854c-2fbf-48a2-90a6-b00534457d2a",
    }}}));
    await page.goto("/ask");
    await page.locator("textarea").fill(question);
    await page.getByRole("button",{name:"Check reports"}).click();
    const card = page.getByRole("region",{name:"Queue status"});
    await expect(card).toContainText(expected);
    if (age > 900 || verdict !== "CONSISTENT") await expect(card.locator(".range")).toHaveText("Unresolved");
    const sent = page.waitForRequest("**/api/requests");
    await card.getByRole("button").click();
    expect((await sent).postDataJSON()).toEqual({ question });
    await expect(card.getByRole("button")).toBeDisabled();
  });
}

test("queue guidance is accessible even without a venue lookup", async ({ page }) => {
  await page.goto("/ask");
  const field = page.getByLabel("Which queue do you want to check?");
  await expect(field).toHaveAccessibleDescription(/café name and branch.*No street address or Maps link needed/);
  await expect(field).toBeEditable();
  await expect(page.getByRole("button", { name: "Check reports" })).toBeDisabled();
});
