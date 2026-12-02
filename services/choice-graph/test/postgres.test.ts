import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { exportSPKI, generateKeyPair } from "jose";
import { AuthenticatedLibrary, createOnlineSession } from "@rezics/narrata/reader";
import { readReaderMapResponse } from "@rezics/narrata/reader-map";
import { signChoiceGraphRequest, type GraphAction } from "../src/authority.ts";
import { installGraphSchema, openGraphDatabase } from "../src/database.ts";
import { createChoiceGraphGateway } from "../src/gateway.ts";
import { encodeChoiceGraphUpload } from "../src/upload.ts";
import { installReaderSchema } from "../src/reader-database.ts";
import { confirmedMap, layout } from "./fixture.ts";

const testDatabaseUrl = process.env.NARRATA_CHOICE_GRAPH_TEST_DATABASE_URL;
const issuer = "https://rezics.test/graph-gateway";
const audience = "narrata-choice-graph";
const entry = fileURLToPath(new URL("../src/server.ts", import.meta.url));
const temp = fileURLToPath(new URL("../../../.temp/", import.meta.url));

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const found = server.address();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (!found || typeof found === "string") throw new Error("Could not reserve a test HTTP port");
  return found.port;
}

async function launch(
  databaseUrl: string,
  publicKeyFile: string,
  cwd: string,
  hosted?: { releases: string; token: string },
) {
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const child = Bun.spawn([process.execPath, "run", entry], {
    cwd, stdout: "ignore", stderr: "pipe",
    env: {
      ...process.env,
      NARRATA_CHOICE_GRAPH_HOST: "127.0.0.1",
      NARRATA_CHOICE_GRAPH_PORT: String(port),
      NARRATA_CHOICE_GRAPH_DATABASE_URL: databaseUrl,
      NARRATA_CHOICE_GRAPH_PUBLIC_KEY_FILE: publicKeyFile,
      NARRATA_CHOICE_GRAPH_ISSUER: issuer,
      NARRATA_CHOICE_GRAPH_AUDIENCE: audience,
      ...(hosted ? { NARRATA_READER_RELEASES_FILE: hosted.releases, NARRATA_READER_TOKEN: hosted.token } : {}),
    },
  });
  async function close() { if (child.exitCode === null) child.kill(); await child.exited; }
  try {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (child.exitCode !== null) break;
      if ((await fetch(origin + "/health/ready").catch(() => undefined))?.ok) return { origin, close };
      await Bun.sleep(40);
    }
    await close();
    throw new Error("Choice Graph failed to become ready: " + await new Response(child.stderr).text());
  } catch (error) {
    await close();
    throw error;
  }
}

test("PostgreSQL retains isolated maps and trusted reader saves across service restarts",
  { skip: !testDatabaseUrl, timeout: 60_000 }, async () => {
    assert(testDatabaseUrl);
    const admin = openGraphDatabase(testDatabaseUrl);
    const database = "narrata_graph_test_" + randomUUID().replaceAll("-", "");
    const url = new URL(testDatabaseUrl);
    url.pathname = "/" + database;
    await mkdir(temp, { recursive: true });
    const scratch = await mkdtemp(join(temp, "choice-graph-http-"));
    const firstCwd = join(scratch, "first");
    const secondCwd = join(scratch, "second");
    await Promise.all([mkdir(firstCwd), mkdir(secondCwd)]);
    const keys = await generateKeyPair("ES256", { extractable: true });
    const signer = { key: keys.privateKey, issuer, audience };
    const publicKeyFile = join(scratch, "verify.pem");
    await writeFile(publicKeyFile, await exportSPKI(keys.publicKey));
    let instance: Awaited<ReturnType<typeof launch>> | undefined;
    let created = false;
    try {
      await admin.query("CREATE DATABASE " + database);
      created = true;
      const local = openGraphDatabase(url.href);
      try {
        await installGraphSchema(local);
        await installGraphSchema(local);
        await installReaderSchema(local);
        await installReaderSchema(local);
      } finally { await local.end(); }
      instance = await launch(url.href, publicKeyFile, firstCwd);
      const { publication, map } = await confirmedMap();
      const publicationId = publication.publicationId;
      const artifactId = publication.artifactId;
      const base = "/choice-graph/v1/" + encodeURIComponent(layout.work_id) + "/" + publicationId;
      const releases = join(scratch, "hosted-releases.json");
      const hosted = { releases, token: "test-only-narrata-reader-trusted-host-token" };
      const author = base + "/author";
      const reader = base + "/reader/" + encodeURIComponent(layout.session_id) + "/" + encodeURIComponent(layout.cursor);
      const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

      async function graphRequest(path: string, action: GraphAction, subject: string, body?: Uint8Array,
        signedBody = body) {
        assert(instance);
        const destination = new URL(path, instance.origin);
        const method = signedBody === undefined ? "GET" : "PUT";
        const token = await signChoiceGraphRequest(signer, new Request(destination, { method }), action, subject, signedBody);
        return fetch(destination, {
          method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          ...(body ? { body: Uint8Array.from(body) } : {}),
        });
      }

      try {
        assert.equal((await fetch(instance.origin + author)).status, 401);
        assert.equal((await graphRequest(author, "read-author", "host-author")).status, 404);
        assert.equal((await graphRequest(base + "/publication", "publish", "host-author", encode({ editions: [] }))).status, 422);
        assert.equal((await graphRequest(author, "read-author", "host-author")).status, 404);
        const upload = encodeChoiceGraphUpload(publication);
        await Promise.all([
          writeFile(join(scratch, "edition.json"), upload),
          writeFile(releases, JSON.stringify([{ workId: layout.work_id, publicationId, upload: "edition.json" }])),
        ]);
        assert.equal((await graphRequest(base + "/publication", "publish", "host-author", upload)).status, 204);
        assert.equal((await graphRequest(base + "/publication", "publish", "host-author", upload)).status, 204);

        const source = publication.relationRows("edge", 0, 1)[0];
        assert(source?.row_type === "edge");
        const page = await graphRequest(author + "/relations/" + encodeURIComponent(source.source_node) + "?limit=1", "read-author", "host-author");
        assert.equal(page.status, 200);
        const visible: unknown = await page.json();
        assert.equal(JSON.stringify(visible).includes(source.target_node), true);

        const mapBytes = encode(map);
        assert.equal((await graphRequest(reader, "record-map", layout.account_id, encode({}), mapBytes)).status, 401);
        assert.equal((await graphRequest(reader, "record-map", layout.account_id, mapBytes)).status, 204);
        assert.equal((await graphRequest(reader, "read-reader", "account:other")).status, 404);
      } finally { publication.free(); }

      await instance.close();
      instance = await launch(url.href, publicKeyFile, secondCwd);
      const gateway = createChoiceGraphGateway({
        upstream: instance.origin, signer,
        authorize: async (request, access) => request.headers.get("cookie") === "rezics_session=already-signed-in"
          && access.kind === "reader" && access.sessionId === layout.session_id ? layout.account_id : undefined,
      });
      const host = Bun.serve({
        hostname: "127.0.0.1", port: 0,
        fetch: async request => await gateway(request) ?? new Response(null, { status: 404 }),
      });
      try {
        const target = "http://127.0.0.1:" + host.port + reader;
        const signedIn = await fetch(target, { headers: { cookie: "rezics_session=already-signed-in" }, redirect: "manual" });
        assert.equal(signedIn.status, 200);
        assert.equal(signedIn.headers.has("set-cookie"), false);
        assert.equal(signedIn.headers.has("location"), false);
        assert.deepEqual(await signedIn.json(), map);
        assert.equal((await fetch(target, { headers: { cookie: "rezics_session=expired" } })).status, 401);
        assert.equal((await graphRequest(author, "read-author", "host-author")).status, 200);
      } finally { await host.stop(true); }

      await instance.close();
      instance = await launch(url.href, publicKeyFile, secondCwd, hosted);
      const hostedPath = "/narrata-reader/v1/" + encodeURIComponent(layout.work_id) + "/" + publicationId;
      const hostedFetch = (operation: string, account = "hosted-reader", init?: RequestInit) => {
        assert(instance);
        const headers = new Headers(init?.headers);
        headers.set("authorization", "Bearer " + hosted.token);
        headers.set("x-narrata-account", account);
        return fetch(instance.origin + hostedPath + operation, { ...init, headers });
      };
      const open = async (account?: string) => {
        const response = await hostedFetch("/open", account, { method: "POST" });
        assert.equal(response.status, 200);
        return await response.json() as { artifactId: string; execution: string; library: number[]; namesId: string | null };
      };
      const loadProgram = async (object: string) => {
        const response = await hostedFetch("/program/" + object);
        assert.equal(response.status, 200);
        return new Uint8Array(await response.arrayBuffer());
      };
      const sessionFor = async () => {
        const entry = await open();
        assert.equal(entry.artifactId, artifactId);
        const transport = async (operation: string, message: Uint8Array) => {
          const response = await hostedFetch(operation, undefined, {
            method: "POST", headers: { "content-type": "application/cbor" }, body: Uint8Array.from(message),
          });
          assert.equal(response.status, 200);
          return new Uint8Array(await response.arrayBuffer());
        };
        const session = createOnlineSession({
          execution: entry.execution,
          library: new AuthenticatedLibrary({
            storeId: Uint8Array.from(entry.library),
            store: { load: bytes => transport("/load", bytes), persist: bytes => transport("/persist", bytes) },
            release: () => undefined, remove: async () => undefined, clearContent: () => undefined,
          }),
          currentArtifact: async () => artifactId,
          loadArtifact: async id => ({
            manifest: await loadProgram(id.slice(9)),
            ...(entry.namesId ? { names: await loadProgram(entry.namesId) } : {}),
            fetchChunk: chunk => loadProgram(chunk.slice(7)),
          }),
        });
        await session.start();
        return { entry, session };
      };
      assert.equal((await fetch(instance.origin + hostedPath + "/open", { method: "POST" })).status, 401);
      const [left, right, other] = await Promise.all([open(), open(), open("other-reader")]);
      assert.deepEqual(left, right);
      assert.notEqual(left.execution, other.execution);
      const play = await sessionFor();
      const initial = await play.session.inspect();
      assert.equal(initial.view.interaction.kind, "choose");
      const action = initial.view.interaction.options[0];
      assert(action);
      const cursor = await play.session.choose(initial.view.cursor, initial.view.interaction.choice_point, [action.id]);
      await play.session.close();
      const capture = (account: string) => hostedFetch("/map", account, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ artifactId, cursor }),
      });
      assert.equal((await capture("other-reader")).status, 409);
      assert.equal((await capture("hosted-reader")).status, 200);
      const hostedMap = base + "/reader/" + encodeURIComponent(left.execution) + "/" + encodeURIComponent(cursor);
      assert.equal((await graphRequest(hostedMap, "read-reader", "other-reader")).status, 404);

      await instance.close();
      instance = await launch(url.href, publicKeyFile, firstCwd, hosted);
      const resumed = await sessionFor();
      try {
        assert.equal((await resumed.session.inspect()).view.cursor, cursor);
        const visible = await graphRequest(hostedMap, "read-reader", "hosted-reader");
        const confirmed = await readReaderMapResponse(visible, { artifactId, cursor });
        assert(confirmed.edges.some(edge => edge.option === action.id));
      } finally { await resumed.session.close(); }

    } finally {
      try {
        await instance?.close();
        if (created) await admin.query("DROP DATABASE " + database + " WITH (FORCE)");
      } finally { await admin.end(); }
    }
  });
