import type { Publication } from "@rezics/narrata/server";
import { decodeReaderMap, type ReaderMapV1 } from "@rezics/narrata/reader-map";
import { checkGraphObject, isDigest, readPublication } from "./publication.ts";
import type { GraphStore, ReleaseKey, ReaderMapKey } from "./store.ts";
export { GraphWriteConflict } from "./store.ts";

export const CHOICE_GRAPH_PREFIX = "/choice-graph/v1/";
export const MAX_MAP_BYTES = 8 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

interface ReaderAccess extends ReleaseKey {
  readonly kind: "reader";
  readonly sessionId: string;
  readonly cursor: string;
}
interface AuthorAccess extends ReleaseKey {
  readonly kind: "author";
}
export type GraphAccess = AuthorAccess | ReaderAccess;
export type GraphGrant = { readonly kind: "author" } | { readonly kind: "reader"; readonly accountId: string };
export type AuthorizeGraph = (request: Request, access: GraphAccess) => GraphGrant | null | Promise<GraphGrant | null>;
export type ReaderMapScope = ReaderMapKey;
export class InvalidReaderMap extends Error {}
export class GraphPublicationMissing extends Error {}

export type GraphRead =
  | { readonly access: AuthorAccess; readonly objectId?: string; readonly relationNode?: string }
  | { readonly access: ReaderAccess };

export function scopeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256
    && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function commitId(value: unknown): value is string {
  return typeof value === "string" && /^commit:[0-9a-f]{64}$/.test(value);
}

export function parseGraphRead(request: Request): GraphRead | undefined {
  const pathname = new URL(request.url).pathname;
  if (request.method !== "GET" || !pathname.startsWith(CHOICE_GRAPH_PREFIX)) return;
  let parts: string[];
  try {
    parts = pathname.slice(CHOICE_GRAPH_PREFIX.length).split("/").map(decodeURIComponent);
  } catch (error) {
    if (error instanceof URIError) return;
    throw error;
  }
  const [workId, publicationId, kind, objectOrSession, cursor] = parts;
  if (!scopeId(workId) || !isDigest(publicationId)) return;
  if (kind === "author") {
    const access: AuthorAccess = { kind, workId, publicationId };
    if (parts.length === 3) return { access };
    if (parts.length === 4 && isDigest(objectOrSession)) return { access, objectId: objectOrSession };
    if (parts.length === 5 && objectOrSession === "relations" && cursor && /^node:[0-9a-f]{32}$/.test(cursor)) {
      return { access, relationNode: cursor };
    }
  }
  if (kind === "reader" && parts.length === 5 && scopeId(objectOrSession) && commitId(cursor)) {
    return { access: { kind, workId, publicationId, sessionId: objectOrSession, cursor } };
  }
}

export function checkMap(bytes: Uint8Array, artifactId: string, cursor: string): void {
  if (bytes.length > MAX_MAP_BYTES) throw new Error("Reader map exceeds the graph service byte limit");
  const value: unknown = JSON.parse(decoder.decode(bytes));
  decodeReaderMap(value, { artifactId, cursor });
}

function missing(): Response {
  return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
}

function payload(bytes: Uint8Array<ArrayBuffer>, mediaType: string): Response {
  return new Response(bytes, {
    headers: { "cache-control": "private, no-store", "content-type": mediaType, "x-content-type-options": "nosniff" },
  });
}

/** Server-owned immutable storage. The HTTP handler has only read operations. */
export class ChoiceGraphService {
  constructor(private readonly store: GraphStore) {}

  async #readPublication(release: ReleaseKey) {
    const bytes = await this.store.description(release);
    return bytes && readPublication(bytes, release.publicationId);
  }

  /** Pass an admitted, checked release from the publisher. Its graph becomes readable after all objects are present. */
  async publish(workId: string, publication: Publication): Promise<void> {
    const publicationId = publication.publicationId;
    if (!scopeId(workId) || !isDigest(publicationId)) throw new Error("Invalid choice graph release");
    const bytes = new Uint8Array(publication.descriptionBytes);
    const { graph, objects } = readPublication(bytes, publicationId);
    if (graph.artifact_id !== publication.artifactId) throw new Error("Mismatched choice graph artifact");
    const graphObjects = new Map<string, Uint8Array>();
    for (const object of objects.values()) {
      const graphBytes = publication.object(object.id);
      if (!graphBytes) throw new Error("Missing choice graph object");
      checkGraphObject(graphBytes, object);
      graphObjects.set(object.id, graphBytes);
    }
    await this.store.register({ release: { workId, publicationId }, description: bytes, objects: graphObjects, publication });
  }

  /** The caller derives the map from that account's confirmed server session. The decoder verifies shape and identity. */
  async recordReaderMap(scope: ReaderMapScope, map: ReaderMapV1): Promise<void> {
    await this.recordMapBytes(scope, new TextEncoder().encode(JSON.stringify(map)));
  }

  async recordMapBytes(scope: ReaderMapKey, bytes: Uint8Array): Promise<void> {
    if (!scopeId(scope.workId) || !isDigest(scope.publicationId) || !scopeId(scope.accountId)
      || !scopeId(scope.sessionId) || !commitId(scope.cursor)) throw new Error("Invalid reader map scope");
    const description = await this.#readPublication(scope);
    if (!description) throw new GraphPublicationMissing("Choice graph publication is not registered");
    try { checkMap(bytes, description.graph.artifact_id, scope.cursor); }
    catch { throw new InvalidReaderMap("Invalid confirmed reader map"); }
    await this.store.recordMap(scope, bytes);
  }

  async handle(request: Request, authorize: AuthorizeGraph): Promise<Response | undefined> {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith(CHOICE_GRAPH_PREFIX)) return undefined;
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
    const read = parseGraphRead(request);
    if (!read) return missing();
    const { access } = read;
    if (access.kind === "author" && "relationNode" in read) return missing();
    if (access.kind === "author") {
      const grant = await authorize(request, access);
      if (grant?.kind !== "author") return missing();
      const description = await this.#readPublication(access);
      if (!description) return missing();
      const objectId = "objectId" in read ? read.objectId : undefined;
      if (objectId === undefined) {
        return payload(new TextEncoder().encode(JSON.stringify(description.graph)), "application/json");
      }
      const object = description.objects.get(objectId);
      if (!object) return missing();
      const data = await this.store.object(access, object.id, object.bytes);
      if (!data) return missing();
      checkGraphObject(data, object);
      return payload(data, "application/octet-stream");
    }
    const grant = await authorize(request, access);
    if (grant?.kind !== "reader" || !scopeId(grant.accountId)) return missing();
    const description = await this.#readPublication(access);
    if (!description) return missing();
    const data = await this.store.map({ ...access, accountId: grant.accountId }, MAX_MAP_BYTES);
    if (!data) return missing();
    checkMap(data, description.graph.artifact_id, access.cursor);
    return payload(data, "application/json");
  }
}
