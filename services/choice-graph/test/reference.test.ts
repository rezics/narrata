import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { decodeReaderMap } from "@rezics/narrata/reader-map";
import { ChoiceGraphService, GraphWriteConflict, InvalidReaderMap, type AuthorizeGraph } from "../src/index.ts";
import { ReferenceGraphStore } from "../src/files.ts";
import { confirmedMap, fixture, layout, requiredObject } from "./fixture.ts";
const temp = resolve(fileURLToPath(new URL("../../../.temp/", import.meta.url)));
const { publication_id: publicationId, work_id: workId, account_id: accountId, session_id: sessionId } = layout;
const base = `https://graph.test/choice-graph/v1/${encodeURIComponent(workId)}/${publicationId}`;
const author: AuthorizeGraph = () => ({ kind: "author" });
const reader: AuthorizeGraph = () => ({ kind: "reader", accountId });

async function inStore(run: (path: string) => Promise<void>): Promise<void> {
  await mkdir(temp, { recursive: true });
  const path = await mkdtemp(join(temp, "choice-graph-test-"));
  try {
    await run(path);
  } finally {
    if (dirname(resolve(path)) !== temp) throw new Error("Invalid test directory");
    await rm(path, { recursive: true, force: true });
  }
}

test("published graph and confirmed personal map survive reopening without any engine or save access", () => inStore(async directory => {
  const { publication, map } = await confirmedMap();
  const service = new ChoiceGraphService(new ReferenceGraphStore(directory));
  const source = map.sources[0];
  assert(source);
  const scope = { workId, publicationId, accountId, sessionId, cursor: source.cursor };
  const mapRoute = new Request(`${base}/reader/${encodeURIComponent(sessionId)}/${encodeURIComponent(scope.cursor)}`);
  const artifactId = publication.artifactId;
  const graph = publication.description.graph;
  const index = requiredObject(publication, graph.index_object_id);
  try {
    assert.equal((await service.handle(new Request(`${base}/author`), author))?.status, 404);
    await Promise.all([service.publish(workId, publication), service.publish(workId, publication)]);
    await service.recordReaderMap(scope, map);
    assert.equal(scope.cursor, layout.cursor);
    assert.deepEqual(await readFile(join(directory, layout.publication)), await readFile(new URL("publication.json", fixture)));
    assert.deepEqual(new Uint8Array(await readFile(join(directory, layout.graph_index))), index);
    const storedMap = await readFile(join(directory, layout.reader_map));
    assert.equal(createHash("sha256").update(storedMap).digest("hex"), layout.reader_map_sha256);
  } finally { publication.free(); }

  const reopened = new ChoiceGraphService(new ReferenceGraphStore(directory));
  const response = await reopened.handle(mapRoute, reader);
  assert(response?.ok);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(decodeReaderMap(await response.json(), { artifactId, cursor: scope.cursor }), map);
  const meta = await reopened.handle(new Request(`${base}/author`), author);
  assert(meta?.ok);
  assert.deepEqual(await meta.json(), graph);
  const data = await reopened.handle(new Request(`${base}/author/${graph.index_object_id}`), author);
  assert(data?.ok);
  assert.deepEqual(new Uint8Array(await data.arrayBuffer()), index);
  assert.equal((await reopened.handle(new Request(`${base}/author/${artifactId.slice(9)}`), author))?.status, 404);

  const denied: AuthorizeGraph = (_request, access) => {
    assert.deepEqual(access, { kind: "reader", workId, publicationId, sessionId, cursor: scope.cursor });
    return { kind: "reader", accountId: "account:bob" };
  };
  assert.equal((await reopened.handle(mapRoute, denied))?.status, 404);
  assert.equal((await reopened.handle(mapRoute, author))?.status, 404);
  assert.equal((await reopened.handle(new Request(`${base}/author`), reader))?.status, 404);
  assert.equal((await reopened.handle(new Request(`${base}/reader/other-session/${encodeURIComponent(scope.cursor)}`), reader))?.status, 404);
  assert.equal((await reopened.handle(new Request(mapRoute, { method: "POST" }), reader))?.status, 405);
  assert.equal(await reopened.handle(new Request("https://graph.test/elsewhere"), reader), undefined);
}));

test("reads the frozen version 1 layout and refuses altered graph object bytes", () => inStore(async directory => {
  const frozenMap = (await readFile(new URL("../../../fixtures/compat/choice-graph-service-v1/reader-map.json", import.meta.url), "utf-8")).trimEnd();
  const graphIndexId = basename(layout.graph_index, ".cbor");
  const fixtures = [
    [layout.publication, await readFile(new URL("publication.json", fixture))],
    [layout.graph_index, await readFile(new URL(`objects/${graphIndexId}.cbor`, fixture))],
    [layout.reader_map, Buffer.from(frozenMap)],
  ] as const;
  for (const [file, bytes] of fixtures) {
    const path = join(directory, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  const reopened = new ChoiceGraphService(new ReferenceGraphStore(directory));
  const map = await reopened.handle(new Request(`${base}/reader/${encodeURIComponent(sessionId)}/${encodeURIComponent(layout.cursor)}`), reader);
  assert.equal(await map?.text(), frozenMap);
  const index = new Request(`${base}/author/${graphIndexId}`);
  assert.equal((await reopened.handle(index, author))?.status, 200);
  const badIndex = Buffer.from(fixtures[1][1]);
  badIndex[badIndex.length - 1] = badIndex.readUInt8(badIndex.length - 1) ^ 1;
  await writeFile(join(directory, layout.graph_index), badIndex);
  await assert.rejects(reopened.handle(index, author), /Invalid choice graph publication/);
}));

test("concurrent confirmed snapshots preserve the first bytes, and invalid cursors fail", () => inStore(async directory => {
  const { publication, map } = await confirmedMap();
  const source = map.sources[0];
  assert(source);
  const scope = { workId, publicationId, accountId, sessionId, cursor: source.cursor };
  try {
    const first = new ChoiceGraphService(new ReferenceGraphStore(directory));
    const second = new ChoiceGraphService(new ReferenceGraphStore(directory));
    await first.publish(workId, publication);
    await assert.rejects(
      first.recordReaderMap({ ...scope, cursor: `commit:${"0".repeat(64)}` }, map),
      InvalidReaderMap,
    );
    const different = { ...map, sources: [{ ...source, complete: !source.complete }] };
    const results = await Promise.allSettled([first.recordReaderMap(scope, map), second.recordReaderMap(scope, different)]);
    const outcome = results.find(result => result.status === "rejected");
    assert(outcome?.reason instanceof GraphWriteConflict);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    await first.recordReaderMap(scope, results[0]?.status === "fulfilled" ? map : different);
  } finally { publication.free(); }
}));
