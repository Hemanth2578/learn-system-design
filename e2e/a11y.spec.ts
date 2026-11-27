import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ready = { waitUntil: "networkidle" } as const;

const PAGES = [
  ["landing page", "/"],
  ["lesson index", "/learn"],
  ["concept lesson", "/learn/concepts/scalability"],
  ["lesson with a widget", "/learn/concepts/partitioning"],
  ["rate limiting lesson", "/learn/concepts/rate-limiting"],
  ["consistent hashing lesson", "/learn/concepts/consistent-hashing"],
  ["consensus lesson", "/learn/concepts/consensus"],
  ["search lesson", "/learn/concepts/search"],
  ["autoscaling lesson", "/learn/concepts/autoscaling"],
  ["multi-region lesson", "/learn/concepts/multi-region"],
  ["estimation lesson", "/learn/concepts/interview-framework"],
  ["case study lesson", "/learn/case-studies/url-shortener"],
  ["playground", "/playground"],
  ["case study canvas", "/design/url-shortener"],
] as const;

async function violations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.help} -> ${v.nodes[0]?.target.join(" ")}`);
}

test.describe("accessibility, light theme", () => {
  test.use({ colorScheme: "light" });
  for (const [name, path] of PAGES) {
    test(`${name} has no detectable violations`, async ({ page }) => {
      await page.goto(path, ready);
      expect(await violations(page)).toEqual([]);
    });
  }
});

test.describe("accessibility, dark theme", () => {
  test.use({ colorScheme: "dark" });
  for (const [name, path] of PAGES) {
    test(`${name} has no detectable violations`, async ({ page }) => {
      await page.goto(path, ready);
      expect(await violations(page)).toEqual([]);
    });
  }
});

test.describe("small screens", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [name, path] of PAGES) {
    test(`${name} does not scroll sideways`, async ({ page }) => {
      await page.goto(path, ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("the canvas is usable on a phone: add a component from the palette", async ({ page }) => {
    await page.goto("/playground", ready);
    const canvas = page.getByLabel("Design canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width).toBeGreaterThan(300);
    await page.getByRole("button", { name: "Cache", exact: true }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(4);
  });
});

test("the skip link moves focus to the main content", async ({ page }) => {
  await page.goto("/learn", ready);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});
