import { expect, test } from "@playwright/test";

test.skip(process.env.NARRATA_HOSTED_BOOK_CHAPTERS !== "1000", "Use the 1000-chapter Hosted Book check.");

test("generates 1000 bilingual chapters and plays across a district", async ({ page }, info) => {
  test.setTimeout(120_000);
  const chapterRequests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/hosted-book-api/chapter") chapterRequests.push(url.searchParams.get("id") ?? "");
  });
  await page.goto("/?hosted-book");
  const toc = page.getByRole("navigation", { name: "Book contents" });
  await expect(toc.locator("button")).toHaveCount(1_000, { timeout: 75_000 });
  await toc.getByText("Harbor survey", { exact: true }).click();
  await toc.getByText("District 31", { exact: true }).click();
  await toc.getByRole("button", { name: "Checkpoint 0992", exact: true }).click();
  await expect(page.getByText("At checkpoint 0992, you opened the survey log.", { exact: false })).toBeVisible();
  expect(chapterRequests).toEqual(["quay", "survey-0992"]);
  await page.getByLabel("Text language").selectOption("zh-Hans");
  await expect(page.getByText("到了巡检点 0992，你翻开巡检簿。", { exact: false })).toBeVisible();
  await page.getByLabel("Text language").selectOption("en");

  const draftResponse = page.waitForResponse(response => response.url().includes("/hosted-book-api/draft"));
  await page.getByRole("button", { name: "Edit chapter" }).click();
  const { documents } = await (await draftResponse).json();
  expect(Object.keys(documents.en)).toEqual(["quay"]);
  expect(Object.keys(documents["zh-Hans"])).toEqual(["quay"]);
  await page.getByRole("button", { name: "Show author graph" }).click();
  const authorGraph = page.getByRole("region", { name: "Author choice graph" });
  await expect(authorGraph.locator('[data-graph-ready="yes"]')).toBeVisible({ timeout: 30_000 });
  await expect(authorGraph.locator("canvas").first()).toBeVisible();
  const clusterList = authorGraph.getByText("Browse graph clusters");
  await clusterList.click();
  await expect.poll(() => authorGraph.getByRole("button", { name: /^Cluster [0-9]+$/ }).count()).toBeGreaterThan(100);
  await clusterList.click();
  await page.screenshot({ path: info.outputPath("survey-author-graph.png") });

  await page.getByRole("button", { name: "Continue interactive reading" }).click();
  await page.getByRole("button", { name: "Open the harbor survey" }).click();
  await page.getByRole("button", { name: "Start in district 31", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Checkpoint 0961" })).toBeVisible();
  await page.getByRole("button", { name: "Take the shortcut" }).click();
  await expect(page.getByRole("heading", { name: "Checkpoint 0963" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Checkpoint 0963" })).toBeVisible();
  await page.getByLabel("Text language").selectOption("zh-Hans");
  await page.getByRole("button", { name: "在这里结束巡检" }).click();
  await expect(page.getByText("你在巡检点 0963 签完字", { exact: false })).toBeVisible();
  await expect(page.getByText("码头尽头", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Show my route" }).click();
  await expect(page.getByRole("list", { name: "Choices taken" }).getByText("抄近路跳过一站")).toBeVisible();
  await page.screenshot({ path: info.outputPath("survey-return.png"), fullPage: true });
});
