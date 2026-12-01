import { Elysia } from "elysia";
import type { Pool } from "pg";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { choiceGraphVerifier, digestBody, type GraphTokenConfig } from "./authority.ts";
import { graphDatabaseReady } from "./database.ts";
import {
  CHOICE_GRAPH_PREFIX, ChoiceGraphService, GraphPublicationMissing, GraphWriteConflict, InvalidReaderMap,
  MAX_MAP_BYTES, commitId, parseGraphRead, scopeId,
} from "./index.ts";
import { PostgresGraphStore } from "./postgres.ts";
import { isDigest } from "./publication.ts";
import { decodeChoiceGraphUpload, MAX_UPLOAD_BYTES } from "./upload.ts";

const privateHeaders = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const pageQuery = Type.Object({
  after: Type.Optional(Type.String({ pattern: "^(0|[1-9][0-9]{0,18})$" })),
  limit: Type.Optional(Type.String({ pattern: "^[1-9][0-9]{0,2}$" })),
}, { additionalProperties: false });
const releaseParams = Type.Object({ workId: Type.String(), publicationId: Type.String() });
const readerParams = Type.Object({ ...releaseParams.properties, sessionId: Type.String(), cursor: Type.String() });

class RequestError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
function json(status: number, value: unknown): Response {
  return Response.json(value, { status, headers: privateHeaders });
}
function responseError(status: number, code: string): Response {
  return json(status, { error: code });
}
function noContent(): Response {
  return new Response(null, { status: 204, headers: privateHeaders });
}

async function readBody(request: Request, maximum: number): Promise<Uint8Array> {
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim();
  if (type !== "application/json") throw new RequestError(415, "json_required");
  const length = request.headers.get("content-length");
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > maximum)) {
    throw new RequestError(413, "body_too_large");
  }
  if (!request.body) throw new RequestError(400, "body_required");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > maximum) {
        await reader.cancel();
        throw new RequestError(413, "body_too_large");
      }
      chunks.push(item.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

export interface ChoiceGraphAppOptions {
  readonly database: Pool;
  readonly authority: GraphTokenConfig;
  readonly log?: (entry: { method: string; status: number; elapsedMs: number }) => void;
}

export function createChoiceGraphApp(options: ChoiceGraphAppOptions) {
  const store = new PostgresGraphStore(options.database);
  const graphs = new ChoiceGraphService(store);
  const verify = choiceGraphVerifier(options.authority);
  let publishing = false;

  async function respond(request: Request, run: () => Promise<Response>): Promise<Response> {
    const started = performance.now();
    let result: Response;
    try { result = await run(); }
    catch (error) {
      if (error instanceof RequestError) result = responseError(error.status, error.code);
      else if (error instanceof GraphWriteConflict) result = responseError(409, "immutable_conflict");
      else if (error instanceof GraphPublicationMissing) result = responseError(404, "publication_unavailable");
      else if (error instanceof InvalidReaderMap) result = responseError(422, "invalid_reader_map");
      else result = responseError(503, "choice_graph_unavailable");
    }
    options.log?.({ method: request.method, status: result.status, elapsedMs: Math.round(performance.now() - started) });
    return result;
  }

  function bounds(url: URL) {
    const entries = [...url.searchParams];
    const query: unknown = Object.fromEntries(entries);
    if (!Value.Check(pageQuery, query) || Object.keys(query).length !== entries.length) throw new RequestError(400, "invalid_page");
    const after = query.after ?? "-1";
    const limit = query.limit === undefined ? 64 : Number(query.limit);
    if (BigInt(after) > 9_223_372_036_854_775_807n || limit > 256) throw new RequestError(400, "invalid_page");
    return { after, limit };
  }

  return new Elysia({ serve: { maxRequestBodySize: MAX_UPLOAD_BYTES } })
    .get("/health/live", () => json(200, { status: "live" }))
    .get("/health/ready", ({ request }) => respond(request, async () =>
      await graphDatabaseReady(options.database) ? json(200, { status: "ready" }) : responseError(503, "schema_unavailable")))
    .get(CHOICE_GRAPH_PREFIX + "*", ({ request }) => respond(request, async () => {
      const route = parseGraphRead(request);
      if (!route) return responseError(404, "graph_unavailable");
      const identity = await verify(request, route.access.kind === "author" ? "read-author" : "read-reader");
      if (!identity) return responseError(401, "invalid_graph_grant");
      if ("relationNode" in route && route.relationNode) {
        const { after, limit } = bounds(new URL(request.url));
        if (!await store.description(route.access)) return responseError(404, "graph_unavailable");
        const rows = await store.edges(route.access, route.relationNode.slice(5), after, limit + 1);
        const edges = rows.slice(0, limit);
        return json(200, { edges, next: rows.length > limit ? edges.at(-1)?.edge_number ?? null : null });
      }
      return await graphs.handle(request, (_request, access) =>
        access.kind === "author" ? { kind: "author" } : { kind: "reader", accountId: identity.subject },
      ) ?? responseError(404, "graph_unavailable");
    }))
    .put(CHOICE_GRAPH_PREFIX + ":workId/:publicationId/publication", { parse: "none" }, ({ request, params }: {
      request: Request; params: unknown;
    }) => respond(request, async () => {
      const identity = await verify(request, "publish");
      if (!identity?.bodyDigest) return responseError(401, "invalid_graph_grant");
      if (!Value.Check(releaseParams, params) || !scopeId(params.workId) || !isDigest(params.publicationId)) {
        return responseError(400, "invalid_release");
      }
      if (publishing) return responseError(429, "publication_in_progress");
      publishing = true;
      try {
        const bytes = await readBody(request, MAX_UPLOAD_BYTES);
        if (digestBody(bytes) !== identity.bodyDigest) return responseError(401, "invalid_graph_grant");
        const publication = await decodeChoiceGraphUpload(bytes, params.publicationId).catch(() => {
          throw new RequestError(422, "invalid_publication");
        });
        try { await graphs.publish(params.workId, publication); } finally { publication.free(); }
        return noContent();
      } finally { publishing = false; }
    }))
    .put(CHOICE_GRAPH_PREFIX + ":workId/:publicationId/reader/:sessionId/:cursor", { parse: "none" }, ({ request, params }: {
      request: Request; params: unknown;
    }) => respond(request, async () => {
      const identity = await verify(request, "record-map");
      if (!identity?.bodyDigest) return responseError(401, "invalid_graph_grant");
      if (!Value.Check(readerParams, params) || !scopeId(params.workId) || !isDigest(params.publicationId)
        || !scopeId(params.sessionId) || !commitId(params.cursor)) {
        return responseError(400, "invalid_reader_scope");
      }
      const bytes = await readBody(request, MAX_MAP_BYTES);
      if (digestBody(bytes) !== identity.bodyDigest) return responseError(401, "invalid_graph_grant");
      await graphs.recordMapBytes({
        workId: params.workId, publicationId: params.publicationId, sessionId: params.sessionId, cursor: params.cursor,
        accountId: identity.subject,
      }, bytes);
      return noContent();
    }));
}
