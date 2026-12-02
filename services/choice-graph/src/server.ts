import { readFile } from "node:fs/promises";
import { importSPKI } from "jose";
import { createChoiceGraphApp } from "./app.ts";
import { graphDatabaseReady, openGraphDatabase } from "./database.ts";
import { ChoiceGraphService } from "./index.ts";
import { PostgresGraphStore } from "./postgres.ts";
import { readerDatabaseReady, readerLibrary } from "./reader-database.ts";
import { loadReaderReleases } from "./reader-releases.ts";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("Set " + name);
  return value;
}

const issuer = required("NARRATA_CHOICE_GRAPH_ISSUER");
const publicKey = await readFile(required("NARRATA_CHOICE_GRAPH_PUBLIC_KEY_FILE"), "utf8");
const key = await importSPKI(publicKey, "ES256");
const port = Number(process.env.NARRATA_CHOICE_GRAPH_PORT ?? "8080");
const hostname = process.env.NARRATA_CHOICE_GRAPH_HOST ?? "127.0.0.1";
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error("Invalid Choice Graph port");
const database = openGraphDatabase(required("NARRATA_CHOICE_GRAPH_DATABASE_URL"));
database.on("error", () => console.error(JSON.stringify({ event: "database_connection_failure" })));

const releaseFile = process.env.NARRATA_READER_RELEASES_FILE;
let releases: Awaited<ReturnType<typeof loadReaderReleases>> | undefined;
let app: ReturnType<typeof createChoiceGraphApp>;
try {
  if (!await graphDatabaseReady(database)) throw new Error("Install the Choice Graph schema before starting the service.");
  const token = releaseFile ? required("NARRATA_READER_TOKEN") : undefined;
  if (releaseFile && !await readerDatabaseReady(database)) throw new Error("Install the hosted reader schema before starting the service.");
  if (releaseFile) {
    const graphs = new ChoiceGraphService(new PostgresGraphStore(database));
    releases = await loadReaderReleases(releaseFile, (workId, publication) => graphs.publish(workId, publication));
  }
  app = createChoiceGraphApp({
    database, authority: { key, issuer, audience: process.env.NARRATA_CHOICE_GRAPH_AUDIENCE ?? "narrata-choice-graph" },
    ...(releases && token ? { reader: { token, publication: releases.publication, library: readerLibrary(database) } } : {}),
    log: entry => console.log(JSON.stringify({ event: "request", ...entry })),
  });
  app.listen({ hostname, port });
  console.log(JSON.stringify({ event: "listening", hostname, port }));
} catch (error) {
  releases?.close();
  await database.end();
  throw error;
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try { await app.stop(); } finally {
    releases?.close();
    await database.end();
  }
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void stop().catch(() => {
      console.error(JSON.stringify({ event: "shutdown_failure" }));
      process.exitCode = 1;
    });
  });
}
