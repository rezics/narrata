import { expect, test, type Page } from "@playwright/test";

async function action(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
}

test("reads a published chapter marker and restores a bilingual online detour", async ({ page, browser }, info) => {
  test.setTimeout(75_000);
  const gameRequests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.includes("/hosted-book-api/program/") || path.endsWith(".wasm")) gameRequests.push(path);
  });
  await page.goto("/?hosted-book");
  await expect(page.getByRole("heading", { name: "Harbor Lights" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Book contents" }).getByText("At the harbor")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("navigation").getByRole("button", { name: "The cargo hold" }).click();
  await expect(page.getByText("The keeper was sorting crates", { exact: false })).toBeVisible();
  expect(gameRequests).toEqual([]);

  const headers = { Origin: new URL(page.url()).origin };
  const inserted = await page.request.post("/hosted-book-api/insert", {
    headers, data: { expectedRevision: 1, afterBlockId: "quay-remainder" },
  });
  expect(inserted.ok()).toBe(true);
  const published = await page.request.post("/hosted-book-api/publish", {
    headers, data: { expectedRevision: 2 },
  });
  expect(published.ok()).toBe(true);
  await page.reload();
  await expect(page.locator('[data-block-id="quay-finish"][data-choice-point]')).toBeVisible();

  await action(page, "Continue interactive reading");
  await expect(page.getByText("A lamp still burned over the quay", { exact: false })).toBeVisible();
  await expect(page.getByText("At the far end of the quay", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check the tide station" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Look in the records room" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Ask the keeper to vouch for you" })).toHaveCount(0);
  expect(gameRequests.some(path => path.includes("/hosted-book-api/program/"))).toBe(true);
  await action(page, "Visit the cargo hold");
  const reader = page.locator(".hosted-book-panel[data-cursor]");
  await expect(page.getByRole("button", { name: "Help sort the cargo" })).toBeEnabled();
  await action(page, "Follow the bell to the signal room");
  await expect(page.getByText("The signal bell stopped", { exact: false })).toBeVisible();
  await expect(page.locator('[data-block-id="hold-resumed"]')).toHaveCount(0);
  const before = await reader.getAttribute("data-cursor");
  if (before === null) throw new Error("The branch has no confirmed cursor.");
  expect(before).toMatch(/^commit:[a-f0-9]{64}$/);
  await page.getByLabel("Text language").selectOption("zh-Hans");
  await expect(page.getByText("你走上上层甲板时，铃声停了", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "转达纸条上的消息" })).toBeEnabled();
  await expect(reader).toHaveAttribute("data-cursor", before);
  await page.reload();
  await expect(page.getByRole("button", { name: "转达纸条上的消息" })).toBeEnabled();
  await expect(reader).toHaveAttribute("data-cursor", before);

  await action(page, "转达纸条上的消息");
  await expect(page.getByText("铃最后响了一声", { exact: false })).toBeVisible();
  await expect(page.getByText("回到货舱，看守把绑最后一个木箱的绳子递给你", { exact: false })).toBeVisible();
  await action(page, "让货物保持原样");
  await expect(page.getByRole("heading", { name: "码头", exact: true })).toBeVisible();
  await expect(page.getByText("看守合上账本", { exact: false })).toBeVisible();
  await expect(page.getByText("码头尽头", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "请看守为你作保" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("chapter-end.png"), fullPage: true });

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const otherPage = await other.newPage();
    await otherPage.goto("/?hosted-book");
    await expect(otherPage.getByRole("navigation", { name: "Book contents" })).toBeVisible();
    await action(otherPage, "Continue interactive reading");
    await action(otherPage, "Stay on the quay");
    await expect(otherPage.getByRole("button", { name: "Take the public ferry" })).toBeEnabled();
    await expect(otherPage.getByRole("button", { name: "Ask the keeper to vouch for you" })).toHaveCount(0);
    expect(await otherPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await other.close(); }
});
