import { expect, test, type Page } from "@playwright/test";

async function action(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
}

test("publishes a chapter marker and restores a bilingual online branch with isolated maps", async ({ page, browser }, info) => {
  test.setTimeout(75_000);
  const gameRequests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.includes("/hosted-book-api/program/") || path.endsWith(".wasm")) gameRequests.push(path);
  });
  await page.goto("/?hosted-book");
  await expect(page.getByRole("heading", { name: "Harbor Lights" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Book contents" }).getByText("At the harbor")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "The cargo hold" }).click();
  await expect(page.getByText("The keeper was sorting crates", { exact: false })).toBeVisible();
  expect(gameRequests).toEqual([]);

  await action(page, "Edit chapter");
  await action(page, "Insert chapter-end choice");
  await expect(page.locator('[data-block-id="quay-finish"][data-choice-point]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-block-id="quay-finish"][data-choice-point]')).toBeVisible();
  await action(page, "Publish interactive edition");
  await expect(page.getByRole("status").getByText("Interactive edition published.")).toBeVisible();
  await action(page, "Show author graph");
  await expect(page.locator('[data-graph-ready="yes"]')).toBeVisible();
  await expect(page.getByRole("region", { name: "Author choice graph" }).locator("canvas").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("author-graph.png") });

  await action(page, "Continue interactive reading");
  await expect(page.getByText("A lamp still burned over the quay", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask the keeper to vouch for you" })).toHaveCount(0);
  expect(gameRequests.some(path => path.includes("/hosted-book-api/program/"))).toBe(true);
  await action(page, "Visit the cargo hold");
  const reader = page.locator(".hosted-book-panel[data-cursor]");
  await expect(page.getByRole("button", { name: "Help sort the cargo" })).toBeEnabled();
  const before = await reader.getAttribute("data-cursor");
  if (before === null) throw new Error("The branch has no confirmed cursor.");
  expect(before).toMatch(/^commit:[a-f0-9]{64}$/);
  await page.getByLabel("Text language").selectOption("zh-Hans");
  await expect(page.getByText("看守正在货舱里整理木箱", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "帮忙整理货物" })).toBeEnabled();
  await expect(reader).toHaveAttribute("data-cursor", before);
  await page.reload();
  await expect(page.getByRole("button", { name: "帮忙整理货物" })).toBeEnabled();
  await expect(reader).toHaveAttribute("data-cursor", before);

  await action(page, "帮忙整理货物");
  await expect(page.getByRole("heading", { name: "码头", exact: true })).toBeVisible();
  await expect(page.getByText("码头尽头", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "请看守为你作保" })).toBeEnabled();
  const mapResponse = page.waitForResponse(response => /\/choice-graph\/v1\/.*\/reader\//.test(response.url()));
  await action(page, "Show my route");
  const map = await mapResponse;
  expect(map.ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Your revealed map" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("chapter-end.png"), fullPage: true });

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const otherPage = await other.newPage();
    await otherPage.goto("/?hosted-book");
    await expect(otherPage.getByRole("navigation", { name: "Book contents" })).toBeVisible();
    await expect(otherPage.getByRole("button", { name: "Edit chapter" })).toHaveCount(0);
    expect((await other.request.get(map.url())).ok()).toBe(false);
    await action(otherPage, "Continue interactive reading");
    await action(otherPage, "Stay on the quay");
    await expect(otherPage.getByRole("button", { name: "Take the public ferry" })).toBeEnabled();
    await expect(otherPage.getByRole("button", { name: "Ask the keeper to vouch for you" })).toHaveCount(0);
    expect(await otherPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await other.close(); }
});
