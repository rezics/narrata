import { createHash, timingSafeEqual } from "node:crypto";
import { commitId, isDigest, scopeId } from "@rezics/narrata/graph/gateway";
import {
  AuthoringError, LibraryQuotaExceeded, LibraryUnavailable, loadAuthoring, type Publication,
} from "@rezics/narrata/server";
import { CborError, ProtocolError, type CacheStore } from "@rezics/narrata/storage";
import type { ReaderMapV1 } from "@rezics/narrata/reader-map";
import type { ReaderMapKey } from "./store.ts";
import { readBody, RequestError } from "./request.ts";

export const HOSTED_READER_PREFIX = "/narrata-reader/v1/";
const privateHeaders = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const maxStoreMessage = 32 * 1024 * 1024;
const artifactPattern = /^artifact:[0-9a-f]{64}$/;

export interface HostedReaderLibrary {
  readonly id: Uint8Array;
  readonly store: CacheStore;
}

export interface HostedReaderOptions {
  /** Server-to-server only. The trusted host admits the account, work and exact edition. */
  readonly token: string;
  readonly publication: (workId: string, publicationId: string) => Publication | undefined;
  readonly library: (accountId: string, workId: string) => Promise<HostedReaderLibrary>;
}

function cbor(value: Uint8Array): Response {
  return new Response(Uint8Array.from(value), {
    headers: { ...privateHeaders, "content-type": "application/cbor" },
  });
}

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

async function capture(
  publication: Publication,
  session: HostedReaderLibrary,
  execution: string,
  cursor: string,
  onMap: (map: ReaderMapV1) => Promise<void>,
): Promise<void> {
  const authoring = await loadAuthoring();
  const evolution = authoring.createEvolution();
  try {
    await evolution.registerPublication(publication);
    await evolution.connectStore(execution, session.store);
    const visits = await evolution.visits().catch(error => {
      if (error instanceof AuthoringError && ["save", "stale_input", "invalid_save"].includes(error.code)) {
        throw new RequestError(409, "reader_position_unconfirmed");
      }
      throw error;
    });
    try {
      const [source] = visits.report().sources;
      if (source?.cursor !== cursor || source.artifact_id !== publication.artifactId) {
        throw new RequestError(409, "reader_position_unconfirmed");
      }
      await onMap(visits.readerMap(publication));
    } finally { visits.free(); }
  } finally { await evolution.close(); }
}

function mapScope(input: unknown, artifactId: string): string {
  if (typeof input !== "object" || input === null || !("artifactId" in input) || !("cursor" in input)
    || typeof input.artifactId !== "string" || !artifactPattern.test(input.artifactId) || !commitId(input.cursor)) {
    throw new RequestError(400, "invalid_reader_position");
  }
  if (input.artifactId !== artifactId) throw new RequestError(409, "reader_position_unconfirmed");
  return input.cursor;
}

export function createHostedReader(
  options: HostedReaderOptions,
  graphs: { recordReaderMap(scope: ReaderMapKey, map: ReaderMapV1): Promise<void> },
) {
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(options.token)) throw new Error("Set a high-entropy trusted reader token");
  const proof = hash("Bearer " + options.token);
  let activeCaptures = 0;

  return async function handle(request: Request): Promise<Response> {
    const auth = request.headers.get("authorization");
    const accountId = request.headers.get("x-narrata-account");
    if (!auth || auth.length > 263 || !timingSafeEqual(hash(auth), proof) || !scopeId(accountId)) {
      throw new RequestError(401, "invalid_reader_grant");
    }
    const url = new URL(request.url);
    const path = url.pathname;
    let parts: string[];
    try { parts = path.slice(HOSTED_READER_PREFIX.length).split("/").map(decodeURIComponent); }
    catch { throw new RequestError(404, "reader_unavailable"); }
    const [workId, publicationId, operation, objectId] = parts;
    if (!path.startsWith(HOSTED_READER_PREFIX) || url.search || !scopeId(workId) || !isDigest(publicationId)) {
      throw new RequestError(404, "reader_unavailable");
    }
    const publication = options.publication(workId, publicationId);
    if (!publication || publication.publicationId !== publicationId) throw new RequestError(404, "publication_unavailable");

    if (request.method === "GET" && operation === "program" && parts.length === 4 && isDigest(objectId)) {
      const ref = publication.description.objects.find(object => object.object_id === objectId);
      if (!ref || !["manifest", "chunk", "names"].includes(ref.role)) throw new RequestError(404, "program_unavailable");
      const bytes = publication.object(objectId);
      if (!bytes) throw new RequestError(404, "program_unavailable");
      return cbor(bytes);
    }
    if (request.method !== "POST" || parts.length !== 3 || !["open", "load", "persist", "map"].some(action => action === operation)) {
      throw new RequestError(404, "reader_unavailable");
    }
    if (operation === "open" && request.body) throw new RequestError(400, "unexpected_open_body");
    const session = await options.library(accountId, workId);
    const execution = "execution:" + Buffer.from(session.id).toString("hex");
    const identity = {
      artifactId: publication.artifactId, publicationId, workId, execution,
      library: Array.from(session.id), namesId: publication.description.names ?? null,
    };
    if (operation === "open") return Response.json(identity, { headers: privateHeaders });
    if (operation === "map") {
      if (activeCaptures >= 2) throw new RequestError(429, "reader_map_busy");
      const bytes = await readBody(request, 1024, "application/json");
      let value: unknown;
      try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
      catch { throw new RequestError(400, "invalid_reader_position"); }
      const cursor = mapScope(value, publication.artifactId);
      if (activeCaptures >= 2) throw new RequestError(429, "reader_map_busy");
      activeCaptures++;
      try {
        await capture(publication, session, execution, cursor, map => graphs.recordReaderMap({
          workId, publicationId, accountId, sessionId: execution, cursor,
        }, map));
      } finally { activeCaptures--; }
      return Response.json(identity, { headers: privateHeaders });
    }
    const message = await readBody(request, maxStoreMessage, "application/cbor");
    try {
      return cbor(await (operation === "load" ? session.store.load(message) : session.store.persist(message)));
    } catch (error) {
      if (error instanceof LibraryQuotaExceeded) throw new RequestError(413, "library_quota");
      if (error instanceof LibraryUnavailable) throw new RequestError(404, "library_unavailable");
      if (error instanceof CborError || error instanceof ProtocolError) throw new RequestError(400, "invalid_save_batch");
      throw error;
    }
  };
}
