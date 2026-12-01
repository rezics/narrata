import { expect, test, type Page } from "@playwright/test";

async function openStory(page: Page, id: string) {
  const response = await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  expect(response?.ok()).toBe(true);
  return page.frameLocator("iframe[title]");
}

test("the catalogue runs every browser demo with its real host", async ({ page, browser }) => {
  let demo = await openStory(page, "gamebook-mountain-letter--local-pack");
  await expect(demo.getByRole("heading", { name: "旧驿站", exact: true })).toBeVisible({ timeout: 30_000 });
  for (const story of ["online-reading", "cold-host"]) {
    demo = await openStory(page, "gamebook-the-lantern-path--" + story);
    await expect(demo.getByRole("heading", { name: "Online story journey", exact: true })).toBeVisible();
  }
  demo = await openStory(page, "gamebook-harbor-lights--chapter-reader");
  await expect(demo.getByRole("navigation", { name: "Book contents" }).locator("button")).toHaveCount(1_000, { timeout: 45_000 });
  demo = await openStory(page, "gamebook-harbor-lights--chapter-editor");
  await expect(demo.getByRole("heading", { name: "Chapter editor" })).toBeVisible();
  demo = await openStory(page, "gamebook-harbor-lights--interactive-reading");
  await demo.getByRole("button", { name: "Visit the cargo hold", exact: true }).click();
  await expect(demo.getByRole("button", { name: "Help sort the cargo", exact: true })).toBeEnabled();

  const reader = await browser.newContext();
  try {
    const readerPage = await reader.newPage();
    await readerPage.goto("http://127.0.0.1:6006/?path=/story/gamebook-harbor-lights--choice-graph");
    const preview = readerPage.frameLocator("#storybook-preview-iframe").frameLocator('iframe[title="Harbor Lights choice graph"]');
    const graph = preview.getByRole("region", { name: "Published choice graph" });
    await expect(graph.locator('[data-graph-ready="yes"]')).toBeVisible({ timeout: 30_000 });
    await expect(preview.getByRole("button", { name: "Edit chapter" })).toHaveCount(0);
    await expect(graph.locator("canvas").first()).toBeVisible();
  } finally { await reader.close(); }

  demo = await openStory(page, "visual-novel-reference--player");
  await expect(demo.getByRole("button", { name: "Continue dialogue" })).toBeEnabled();
  demo = await openStory(page, "visual-novel-reference--editor");
  await expect(demo.getByRole("heading", { name: "Edit the opening" })).toBeVisible();
});
