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
  await expect(page.getByRole("navigation", { name: "Book contents" }).getByText("At the harbor")).toBeVisible({ timeout: 20_000 });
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
  const authorGraph = page.getByRole("region", { name: "Author choice graph" });
  await expect(authorGraph.locator("canvas").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("author-graph.png") });
  await authorGraph.getByText("Browse graph clusters").click();
  await expect(authorGraph.getByRole("button", { name: "The signal room" }).first()).toBeVisible();
  await page.getByLabel("Text language").selectOption("zh-Hans");
  await expect(page.locator('[data-graph-ready="yes"]')).toBeVisible();
  await authorGraph.getByText("Browse graph clusters").click();
  await authorGraph.getByRole("button", { name: "信号室" }).first().click();
  await expect(authorGraph.getByRole("button", { name: "Back one graph level" })).toBeVisible();
  await action(page, "Back one graph level");
  await expect(authorGraph.getByText("Browse graph clusters")).toBeVisible();
  await page.getByLabel("Text language").selectOption("en");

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
  const mapResponse = page.waitForResponse(response => /\/choice-graph\/v1\/.*\/reader\//.test(response.url()));
  await action(page, "Show my route");
  const map = await mapResponse;
  expect(map.ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "Your revealed map" })).toBeVisible();
  const choicesTaken = page.getByRole("list", { name: "Choices taken" });
  const frontier = page.getByRole("list", { name: "Visible options" });
  await expect(choicesTaken.getByText("去货舱看看")).toBeVisible();
  await expect(choicesTaken.getByText("转达纸条上的消息")).toBeVisible();
  await expect(frontier.getByText("请看守为你作保")).toBeVisible();
  await expect(page.getByRole("img", { name: "Visited story connections" }).locator("g title").filter({ hasText: "信号室" }).first()).toHaveText("信号室");
  await page.screenshot({ path: info.outputPath("chapter-end.png"), fullPage: true });
  const returned = await reader.getAttribute("data-cursor");
  let mapFetches = 0;
  page.on("request", request => { if (request.url() === map.url()) mapFetches++; });
  const translated = page.waitForRequest(request => {
    if (!request.url().endsWith("/hosted-book-api/content")) return false;
    const body = request.postDataJSON();
    return body.language === "en" && body.items.some((item: { key: string }) => item.key.startsWith("option-id."));
  });
  await page.getByLabel("Text language").selectOption("en");
  await expect(choicesTaken.getByText("Relay the message")).toBeVisible();
  await expect(frontier.getByText("Ask the keeper to vouch for you")).toBeVisible();
  const translationRequest = (await translated).postDataJSON();
  expect(translationRequest.items.every((item: { kind: string }) => item.kind === "label")).toBe(true);
  expect(mapFetches).toBe(0);
  expect(await reader.getAttribute("data-cursor")).toBe(returned);

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const otherPage = await other.newPage();
    await otherPage.goto("/?hosted-book");
    await expect(otherPage.getByRole("navigation", { name: "Book contents" })).toBeVisible();
    await expect(otherPage.getByRole("button", { name: "Edit chapter" })).toHaveCount(0);
    expect((await other.request.get(map.url())).ok()).toBe(false);
    await action(otherPage, "Choice graph");
    const readerGraph = otherPage.getByRole("region", { name: "Published choice graph" });
    await expect(readerGraph.locator('[data-graph-ready="yes"]')).toBeVisible();
    await expect(readerGraph.locator("canvas").first()).toBeVisible();
    await otherPage.reload();
    await expect(readerGraph.locator('[data-graph-ready="yes"]')).toBeVisible();
    await action(otherPage, "Continue interactive reading");
    await action(otherPage, "Stay on the quay");
    await expect(otherPage.getByRole("button", { name: "Take the public ferry" })).toBeEnabled();
    await expect(otherPage.getByRole("button", { name: "Ask the keeper to vouch for you" })).toHaveCount(0);
    expect(await otherPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally { await other.close(); }
});
