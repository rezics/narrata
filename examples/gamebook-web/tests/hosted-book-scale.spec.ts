import { expect, test } from "@playwright/test";
import { decodeIndex } from "@rezics/narrata/graph";
import { readReaderMapResponse } from "@rezics/narrata/reader-map";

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

  const { request } = page;
  const origin = new URL(page.url()).origin;
  const api = "/hosted-book-api/";
  const catalogue = await request.get(api + "catalogue");
  expect(catalogue.ok()).toBe(true);
  const { artifactId, publicationId, workId } = await catalogue.json();
  const graph = `/choice-graph/v1/${workId}/${publicationId}`;
  const draft = await request.get(api + "draft?chapter=quay");
  expect(draft.ok()).toBe(true);
  const { documents } = await draft.json();
  expect(Object.keys(documents.en)).toEqual(["quay"]);
  expect(Object.keys(documents["zh-Hans"])).toEqual(["quay"]);
  const description = await request.get(graph + "/author");
  expect(description.ok()).toBe(true);
  const { index_object_id: indexId } = await description.json();
  const indexObject = await request.get(graph + "/author/" + indexId);
  expect(indexObject.ok()).toBe(true);
  const index = await decodeIndex(new Uint8Array(await indexObject.body()), indexId);
  expect(index.clusters.length).toBeGreaterThan(100);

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
  const cursor = await page.locator(".hosted-book-panel[data-cursor]").getAttribute("data-cursor");
  if (cursor === null) throw new Error("The survey has no confirmed cursor.");
  expect(cursor).toMatch(/^commit:[0-9a-f]{64}$/);
  const headers = { Origin: origin };
  const session = await request.post(api + "session", { headers });
  expect(session.ok()).toBe(true);
  const { execution } = await session.json();
  const captured = await request.post(api + "map", { headers, data: { artifactId, cursor } });
  expect(captured.ok()).toBe(true);
  const route = await request.get(graph + "/reader/" + encodeURIComponent(execution) + "/" + encodeURIComponent(cursor));
  const map = await readReaderMapResponse(new Response(new Uint8Array(await route.body()), {
    status: route.status(), headers: route.headers(),
  }), { artifactId, cursor });
  const items = map.edges.flatMap(edge => edge.option ? [{ kind: "label", provider: "hosted-book", key: "option-id." + edge.option }] : []);
  const labels = await request.post(api + "content", { headers, data: { artifactId, language: "zh-Hans", items } });
  expect(labels.ok()).toBe(true);
  expect(await labels.json()).toContainEqual(expect.objectContaining({ payload: { text: "抄近路跳过一站" } }));
  await page.screenshot({ path: info.outputPath("survey-return.png"), fullPage: true });
});
