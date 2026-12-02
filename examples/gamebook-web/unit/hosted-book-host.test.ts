import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { createGraphController } from "@rezics/narrata/graph";
import { openBook, type Resolution } from "@rezics/narrata/reader";
import { readReaderMapResponse } from "@rezics/narrata/reader-map";
import { z } from "zod";
import { createHostedBookHost } from "../scripts/hosted-book-host.ts";

const release = z.object({ artifactId: z.string(), namesId: z.string(), publicationId: z.string(), workId: z.string() });
const session = z.object({ execution: z.string(), author: z.boolean(), library: z.array(z.number()).length(16) });

test("host binds graph access and online saves to the authenticated execution", { timeout: 20_000 }, async () => {
  const host = await createHostedBookHost();
  const server = createServer((request, response) => {
    void host.handle(request, response).then(handled => {
      if (!handled) response.writeHead(404).end();
    }).catch(error => {
      response.writeHead(500).end(String(error));
    });
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    const api = `${origin}/hosted-book-api/`;
    function post(path: string, token?: string, body?: unknown) {
      return fetch(api + path, { method: "POST", headers: {
        Origin: origin, ...(token ? { Cookie: token } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    }
    async function authenticate() {
      const response = await post("session");
      assert.equal(response.status, 200);
      const token = response.headers.get("Set-Cookie")?.split(";")[0];
      assert.ok(token);
      return { ...session.parse(await response.json()), token };
    }
    const ordinary = await fetch(api + "chapter?id=quay&language=zh-Hans");
    assert.equal(ordinary.status, 200);
    assert.match(await ordinary.text(), /码头上还亮着一盏灯/);
    const prohibited = await fetch(api + "session", { method: "POST", headers: { Origin: "https://external.invalid" } });
    assert.equal(prohibited.status, 403);
    const editor = await authenticate();
    const reader = await authenticate();
    assert.equal(editor.author, true);
    assert.equal(reader.author, false);
    assert.notDeepEqual(editor.library, reader.library);
    assert.notEqual(editor.execution, reader.execution);
    const catalogue = release.parse(await (await fetch(api + "catalogue")).json());
    const foreign = await post("content", reader.token, {
      artifactId: catalogue.artifactId, language: "en",
      items: [{ kind: "body", provider: "different", key: "quay" }],
    });
    assert.equal(foreign.status, 200);
    assert.deepEqual(await foreign.json(), [{ status: "unavailable" }]);
    const graph = `${origin}/choice-graph/v1/${catalogue.workId}/${catalogue.publicationId}`;
    const editorGraph = await fetch(graph + "/author", { headers: { Cookie: editor.token } });
    assert.equal(editorGraph.status, 200);
    const graphInfo = z.object({
      index_object_id: z.string(),
      labels: z.array(z.object({ cluster: z.string(), object_id: z.string() })),
    }).parse(await editorGraph.json());
    assert.equal((await fetch(graph + "/author")).status, 404);
    assert.equal((await fetch(graph + "/author", { headers: { Cookie: reader.token } })).status, 200);
    assert.equal((await fetch(graph + "/author/" + graphInfo.index_object_id, { headers: { Cookie: reader.token } })).status, 200);
    const authorPath = graph + "/author";
    for (const [language, title] of [["en", "The signal room"], ["zh-Hans", "信号室"]] as const) {
      const controller = createGraphController({
        indexId: graphInfo.index_object_id,
        labels: graphInfo.labels.map(label => ({ cluster: label.cluster.slice("cluster:".length), objectId: label.object_id })),
        overviewTitleLimit: 32,
        async fetchObject(id) {
          const reply = await fetch(authorPath + "/" + id, { headers: { Cookie: reader.token } });
          assert.equal(reply.status, 200);
          return new Uint8Array(await reply.arrayBuffer());
        },
        resolver: { async resolve({ items }) {
          const reply = await post("content", reader.token, {
            artifactId: catalogue.artifactId, language,
            items: items.map(({ content }) => ({ kind: "label", ...content })),
          });
          assert.equal(reply.status, 200);
          return await reply.json() as Resolution[];
        } },
      });
      try {
        assert.equal(await controller.start(), true);
        const signal = controller.getSnapshot().screen?.nodes.find(node => node.label === title);
        assert.ok(signal?.enter);
        assert.equal(await controller.enterCluster(signal.enter.cluster), true);
        assert.equal(controller.getSnapshot().screen?.level, "cluster");
        assert.equal(await controller.back(), true);
        assert.equal(controller.getSnapshot().screen?.level, "work");
      } finally { controller.dispose(); }
    }
    assert.equal((await post("publish", reader.token, { expectedRevision: 1 })).status, 403);
    const bareArtifact = catalogue.artifactId.slice("artifact:".length);
    const program = `${api}program/${bareArtifact}/`;
    assert.equal((await fetch(program + bareArtifact)).status, 401);
    assert.equal((await fetch(program + graphInfo.index_object_id, { headers: { Cookie: editor.token } })).status, 404);
    async function programObject(id: string) {
      const response = await fetch(program + id, { headers: { Cookie: reader.token } });
      assert.equal(response.status, 200);
      return new Uint8Array(await response.arrayBuffer());
    }
    async function stored(action: "load" | "persist", body: Uint8Array) {
      const response = await fetch(api + action, { method: "POST", headers: {
        Origin: origin, Cookie: reader.token, "Content-Type": "application/cbor",
      }, body: Uint8Array.from(body) });
      assert.equal(response.status, 200, response.ok ? undefined : await response.text());
      return new Uint8Array(await response.arrayBuffer());
    }
    const book = await openBook({
      execution: reader.execution, manifest: await programObject(bareArtifact), names: await programObject(catalogue.namesId),
      fetchChunk: id => programObject(id.slice("object:".length)),
      storage: { load: input => stored("load", input), persist: input => stored("persist", input) },
    });
    try {
      const initial = (await book.inspect()).view;
      assert.equal(initial.interaction.kind, "choose");
      const visit = initial.interaction.options.find(option => option.key === "visit");
      assert.ok(visit);
      await book.choose(initial.cursor, initial.interaction.choice_point, [visit.id]);
      const confirmed = (await book.inspect()).view;
      assert.equal((await post("map", reader.token, { artifactId: catalogue.artifactId, cursor: initial.cursor })).status, 409);
      assert.equal((await post("map", editor.token, { artifactId: catalogue.artifactId, cursor: confirmed.cursor })).status, 409);
      const captured = await post("map", reader.token, { artifactId: catalogue.artifactId, cursor: confirmed.cursor });
      assert.equal(captured.status, 200, captured.ok ? undefined : await captured.text());
      const mapPath = `${graph}/reader/${encodeURIComponent(reader.execution)}/${encodeURIComponent(confirmed.cursor)}`;
      assert.equal((await fetch(mapPath, { headers: { Cookie: editor.token } })).status, 404);
      const map = await readReaderMapResponse(await fetch(mapPath, { headers: { Cookie: reader.token } }), {
        artifactId: catalogue.artifactId, cursor: confirmed.cursor,
      });
      assert.ok(map.units.some(unit => unit.content.key === "hold"));
      assert.equal(map.units.some(unit => unit.content.key === "signal"), false);
      assert.ok(map.edges.some(edge => edge.option === visit.id));
      for (const [language, text] of [["en", "Visit the cargo hold"], ["zh-Hans", "去货舱看看"]] as const) {
        const translations = await post("content", reader.token, {
          artifactId: map.artifact_id, language,
          items: [visit.id, "option:" + "00".repeat(16)].map(id => ({
            kind: "label", provider: "hosted-book", key: "option-id." + id,
          })),
        });
        assert.equal(translations.status, 200);
        assert.deepEqual(await translations.json(), [
          { status: "ok", revision: `harbor-lights:1:${language}`, payload: { text } },
          { status: "unavailable" },
        ]);
      }
      assert.equal((await post("insert", editor.token, { expectedRevision: 1, afterBlockId: "quay-remainder" })).status, 200);
      assert.equal((await post("publish", editor.token, { expectedRevision: 2 })).status, 200);
      assert.equal((await fetch(graph + "/author", { headers: { Cookie: reader.token } })).status, 404);
      assert.equal((await fetch(graph + "/author", { headers: { Cookie: editor.token } })).status, 200);
      assert.equal((await fetch(mapPath, { headers: { Cookie: reader.token } })).status, 200);
    } finally { await book.close(); }
  } finally {
    if (server.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await host.close();
  }
});
