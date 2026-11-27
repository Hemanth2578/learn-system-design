import { expect, test } from "@playwright/test";

// "networkidle" gives the client bundle time to hydrate before a test clicks anything.
const ready = { waitUntil: "networkidle" } as const;

test("the landing page leads into the first lesson", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("system design");
  await page.getByRole("link", { name: "Start learning" }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await page.getByRole("main").getByRole("link", { name: "Scalability and load balancing" }).first().click();
  await expect(page).toHaveURL(/\/learn\/concepts\/scalability$/);
  await expect(page.getByRole("heading", { level: 1, name: "Scalability and load balancing" })).toBeVisible();
});

test("quiz feedback and lesson progress are remembered across a reload", async ({ page }) => {
  await page.goto("/learn/concepts/scalability", ready);
  const quiz = page.locator("form").filter({ hasText: "9,000 rps" });

  await quiz.getByLabel("6", { exact: true }).check();
  await quiz.getByRole("button", { name: "Check answer" }).click();
  await expect(quiz.getByRole("status")).toContainText("Not quite");

  await quiz.getByLabel("10", { exact: true }).check();
  await quiz.getByRole("button", { name: "Check answer" }).click();
  await expect(quiz.getByRole("status")).toContainText("Correct.");

  await page.getByRole("button", { name: "Mark as complete" }).click();
  await expect(page.getByRole("button", { name: "Completed" })).toHaveAttribute("aria-pressed", "true");

  await page.reload(ready);
  await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Lessons" })).toContainText("1/6 done");
});

test("prerequisites are advisory and clear once met", async ({ page }) => {
  await page.goto("/learn/concepts/replication", ready);
  await expect(page.getByRole("note")).toContainText("Scalability and load balancing");
  await expect(page.getByRole("heading", { level: 1, name: "Replication" })).toBeVisible();

  await page.goto("/learn/concepts/scalability", ready);
  await page.getByRole("button", { name: "Mark as complete" }).click();
  await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();

  await page.goto("/learn/concepts/replication", ready);
  await expect(page.getByRole("note")).toHaveCount(0);
});

test("lesson widgets respond to input", async ({ page }) => {
  await page.goto("/learn/concepts/scalability", ready);
  const widget = page.getByRole("group", { name: "Try it: size the server pool" });
  await expect(widget).toContainText("300%");
  await widget.getByLabel("App servers (1,000 rps each)").fill("4");
  await expect(widget).toContainText("75%");
  await expect(widget).toContainText("0%");
});

test("an unknown lesson shows the not-found page", async ({ page }) => {
  const response = await page.goto("/learn/concepts/does-not-exist");
  expect(response?.status()).toBe(404);
});

test("the sitemap and robots files list the content", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  for (const path of ["/learn/concepts/caching", "/learn/case-studies/chat-system", "/design/news-feed", "/playground"]) {
    expect(xml).toContain(path);
  }
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Sitemap:");
});
