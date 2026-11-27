import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const ready = { waitUntil: "networkidle" } as const;

test("find the bottleneck, fix it, then undo", async ({ page }) => {
  await page.goto("/playground", ready);

  await page.getByRole("spinbutton", { name: /requests per second/i }).fill("3000");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByText(/Bottleneck:/)).toContainText("App server");

  await page.locator(".react-flow__node").filter({ hasText: "App server" }).click();
  await page.getByRole("spinbutton", { name: "Replicas" }).fill("4");
  // With more app servers, the database becomes the next bottleneck.
  await expect(page.getByText(/Bottleneck:/)).toContainText("SQL database");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/Bottleneck:/)).toContainText("App server");
});

test("a component added with a click is flagged until it is connected", async ({ page }) => {
  await page.goto("/playground", ready);
  await expect(page.locator(".react-flow__node")).toHaveCount(3);

  await page.getByRole("button", { name: "Cache", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await expect(page.getByText("cache-1 receives no traffic")).toBeVisible();
});

test("a failed single point of failure takes the service down", async ({ page }) => {
  await page.goto("/playground", ready);
  await page.getByRole("button", { name: "Run simulation" }).click();
  await page.locator(".react-flow__node").filter({ hasText: "SQL database" }).click();
  await page.getByRole("button", { name: "Simulate failure" }).click();
  await expect(page.getByText("Down", { exact: true })).toBeVisible();
  await expect(page.locator("dl[aria-live]").first()).toContainText("100%");
});

test("designs can be exported and imported, and bad files are rejected", async ({ page }) => {
  await page.goto("/playground", ready);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  const saved = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(saved.version).toBe(1);
  expect(saved.nodes).toHaveLength(3);

  saved.workload.rps = 7777;
  const fileInput = page.getByLabel("Import design file");
  await fileInput.setInputFiles({ name: "design.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saved)) });
  await expect(page.getByRole("spinbutton", { name: /requests per second/i })).toHaveValue("7777");

  await fileInput.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{nope") });
  // Next.js renders its own route-announcer alert, so match ours by its text.
  await expect(page.getByRole("alert").filter({ hasText: "Import failed" })).toContainText("not valid JSON");
});
