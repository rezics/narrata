import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { exportSPKI, generateKeyPair } from "jose";
import { signChoiceGraphRequest, type GraphAction } from "../src/authority.ts";
import { installGraphSchema, openGraphDatabase } from "../src/database.ts";
import { createChoiceGraphGateway } from "../src/gateway.ts";
import { encodeChoiceGraphUpload } from "../src/upload.ts";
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

async function launch(databaseUrl: string, publicKeyFile: string, cwd: string) {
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

test("PostgreSQL service restarts and a native host session opens an isolated map without a second login",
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
      try { await installGraphSchema(local); await installGraphSchema(local); } finally { await local.end(); }
      instance = await launch(url.href, publicKeyFile, firstCwd);
      const { publication, map } = await confirmedMap();
      const base = "/choice-graph/v1/" + encodeURIComponent(layout.work_id) + "/" + publication.publicationId;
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
    } finally {
      try {
        await instance?.close();
        if (created) await admin.query("DROP DATABASE " + database + " WITH (FORCE)");
      } finally { await admin.end(); }
    }
  });
