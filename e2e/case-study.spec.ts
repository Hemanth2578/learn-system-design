import { expect, test } from "@playwright/test";

const ready = { waitUntil: "networkidle" } as const;

test("the checker scores the starter, a sample solution, and undo restores the starter", async ({ page }) => {
  await page.goto("/design/url-shortener", ready);
  const checks = page.getByRole("region", { name: "Design checks" });

  await expect(checks).toContainText("0 of 6 checks pass");
  await expect(checks).toContainText("Hint:");

  await checks.getByRole("button", { name: "Show a sample solution" }).click();
  await expect(checks).toContainText("6 of 6 checks pass");
  await expect(page.locator(".react-flow__node")).toHaveCount(5);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(checks).toContainText("0 of 6 checks pass");
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
});

test("every study's sample solution passes every check", async ({ page }) => {
  for (const [id, total] of [
    ["url-shortener", 6],
    ["rate-limiter", 6],
    ["news-feed", 8],
    ["typeahead", 9],
    ["notification-system", 8],
    ["chat-system", 8],
    ["video-streaming", 9],
    ["web-crawler", 9],
    ["file-sync", 10],
    ["ride-sharing", 8],
    ["payments", 10],
    ["key-value-store", 8],
    ["ticket-booking", 11],
  ] as const) {
    await page.goto(`/design/${id}`, ready);
    const checks = page.getByRole("region", { name: "Design checks" });
    await checks.getByRole("button", { name: "Show a sample solution" }).click();
    await expect(checks).toContainText(`${total} of ${total} checks pass`);
  }
});

test("every case study teaches how to present it in an interview", async ({ page }) => {
  for (const id of [
    "url-shortener", "rate-limiter", "news-feed", "typeahead", "notification-system", "chat-system", "video-streaming",
    "web-crawler", "file-sync", "ride-sharing", "payments", "key-value-store", "ticket-booking",
  ]) {
    await page.goto(`/learn/case-studies/${id}`, ready);
    for (const heading of [/^In plain words$/, /^How to approach this in an interview$/, /^Design options and trade-offs$/, /^Trade-offs interviewers probe$/, /^Common mistakes$/]) {
      expect(await page.getByRole("heading", { level: 2, name: heading }).count(), `${id} ${heading}`).toBe(1);
    }
    expect(await page.getByText("In the interview", { exact: true }).count(), `${id} interview tip`).toBeGreaterThanOrEqual(1);
  }
});

test("the lesson links to its canvas, and the canvas links back", async ({ page }) => {
  await page.goto("/learn/case-studies/url-shortener", ready);
  await page.getByRole("link", { name: "Design it on the canvas" }).click();
  await expect(page).toHaveURL(/\/design\/url-shortener$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("URL shortener");
  await page.getByRole("link", { name: "Back to the lesson" }).click();
  await expect(page).toHaveURL(/\/learn\/case-studies\/url-shortener$/);
});

test("a connection's route can be changed from the properties panel", async ({ page }) => {
  await page.goto("/design/news-feed", ready);
  await page.getByRole("button", { name: "Show a sample solution" }).click();
  await expect(page.locator(".react-flow__edge-text")).toHaveCount(2);

  // Edges are selected with a click handler on the group, so dispatch the click directly.
  await page.getByRole("group", { name: "Edge from appServer-1 to cache-1" }).dispatchEvent("click");
  const panel = page.getByRole("region", { name: "Connection" });
  await expect(panel).toContainText("appServer-1 to cache-1");

  await panel.getByText("All requests").click();
  await expect(page.locator(".react-flow__edge-text")).toHaveCount(1);
});

test("leaving for the free playground clears study mode", async ({ page }) => {
  await page.goto("/design/news-feed", ready);
  await page.getByRole("link", { name: "Back to the lesson" }).click();
  await page.getByRole("link", { name: "Open the playground" }).click();
  await expect(page).toHaveURL(/\/playground$/);
  await expect(page.getByRole("heading", { level: 1, name: "Playground" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Design checks" }).locator("visible=true")).toHaveCount(0);
});
