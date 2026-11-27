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
  await expect(page.getByRole("navigation", { name: "Lessons" })).toContainText("1/28 done");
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

test("every concept lesson renders an interactive widget without errors", async ({ page, request }) => {
  test.setTimeout(180_000);
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>[^<]*?(\/learn\/concepts\/[a-z-]+)<\/loc>/g)].map((m) => m[1]);
  expect(paths.length).toBeGreaterThanOrEqual(28);

  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()}: ${m.text()}`));

  for (const path of paths) {
    await page.goto(path, ready);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Every lesson has at least one interactive widget and at least one quiz.
    expect(await page.getByRole("group").filter({ hasText: /Try it/i }).count(), `${path} widget`).toBeGreaterThanOrEqual(1);
    expect(await page.locator("form").count(), `${path} quiz`).toBeGreaterThanOrEqual(1);
    // Every concept lesson follows the same teaching structure, from beginner explanation to interview trade-offs.
    for (const heading of [/^In plain words$/, /^When to use it/, /^How to use it/, /^Pros and cons/, /^Trade-offs interviewers probe$/, /^Common mistakes$/]) {
      expect(await page.getByRole("heading", { level: 2, name: heading }).count(), `${path} ${heading}`).toBe(1);
    }
    expect(await page.getByText("In the interview", { exact: true }).count(), `${path} interview tip`).toBeGreaterThanOrEqual(1);
  }
  expect(problems).toEqual([]);
});

test("the lesson index groups lessons by level", async ({ page }) => {
  await page.goto("/learn", ready);
  const main = page.getByRole("main");
  for (const level of ["Beginner", "Intermediate", "Advanced"]) {
    await expect(main.getByRole("heading", { level: 3, name: level }).first()).toBeVisible();
  }
});

test("the estimator turns user numbers into rates and storage", async ({ page }) => {
  await page.goto("/learn/concepts/interview-framework", ready);
  const widget = page.getByRole("group", { name: "Try it: back-of-envelope estimator" });
  await expect(widget).toContainText("5.79K/s"); // 50M users x 10 actions per day / 86,400 s
  await widget.getByLabel("Daily active users").fill("100");
  await expect(widget).toContainText("11.57K/s");
});

test("the rate limiter shows the fixed-window boundary burst and the sliding-window fix", async ({ page }) => {
  await page.goto("/learn/concepts/rate-limiting", ready);
  const widget = page.getByRole("group", { name: /Try it: rate limiting/ });
  await expect(widget).toContainText("10 of 10"); // fixed window lets the double burst through
  await widget.getByText("Sliding window", { exact: true }).click();
  await expect(widget).toContainText("5 of 10");
});

test("a cluster without a majority cannot elect a leader", async ({ page }) => {
  await page.goto("/learn/concepts/consensus", ready);
  const widget = page.getByRole("group", { name: "Try it: can this cluster elect a leader?" });
  await expect(widget).toContainText("A leader can be elected");
  await widget.getByLabel("Nodes that have crashed").fill("3");
  await expect(widget.locator("dl")).toContainText("no");
});

test("a Bloom filter reports a rising false positive rate as it fills", async ({ page }) => {
  await page.goto("/learn/concepts/bloom-filters", ready);
  const widget = page.getByRole("group", { name: /Try it: a Bloom filter/ });
  const rate = async () => Number((await widget.getByText("False positive rate (theory)").locator("xpath=following-sibling::dd").innerText()).replace("%", ""));
  const before = await rate();
  await widget.getByLabel("Items added").fill("500");
  await expect.poll(rate).toBeGreaterThan(before);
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
