import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import type { Publication } from "@rezics/narrata/server";
import { decodeReaderMap, type ReaderMapV1 } from "@rezics/narrata/reader-map";
import { putImmutable, readBounded } from "./files.ts";
import { checkGraphObject, isDigest, MAX_DESCRIPTION_BYTES, readPublication } from "./publication.ts";
export { GraphWriteConflict } from "./files.ts";

const ROUTE = "/choice-graph/v1/";
const MAX_MAP_BYTES = 8 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

interface Release {
  readonly workId: string;
  readonly publicationId: string;
}
interface ReaderAccess extends Release {
  readonly kind: "reader";
  readonly sessionId: string;
  readonly cursor: string;
}
interface AuthorAccess extends Release {
  readonly kind: "author";
}
export type GraphAccess = AuthorAccess | ReaderAccess;
export type GraphGrant = { readonly kind: "author" } | { readonly kind: "reader"; readonly accountId: string };
export type AuthorizeGraph = (request: Request, access: GraphAccess) => GraphGrant | null | Promise<GraphGrant | null>;
export interface ReaderMapScope extends Omit<ReaderAccess, "kind"> {
  readonly accountId: string;
}

function scopeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256
    && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/u.test(value);
}

function commitId(value: unknown): value is string {
  return typeof value === "string" && /^commit:[0-9a-f]{64}$/.test(value);
}

function hashScope(...values: string[]): string {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

function checkMap(bytes: Uint8Array, artifactId: string, cursor: string): void {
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
  readonly #root: string;

  constructor(directory: string) {
    this.#root = resolve(directory, "choice-graph-v1");
  }

  #releaseDirectory(workId: string, publicationId: string): string {
    if (!scopeId(workId) || !isDigest(publicationId)) throw new Error("Invalid choice graph release");
    return join(this.#root, hashScope(workId), publicationId);
  }

  #mapPath(directory: string, accountId: string, sessionId: string, cursor: string): string {
    if (!scopeId(accountId) || !scopeId(sessionId) || !commitId(cursor)) throw new Error("Invalid reader map scope");
    return join(directory, "readers", hashScope(accountId, sessionId), `${cursor.slice(7)}.json`);
  }

  async #readPublication(directory: string, publicationId: string) {
    const bytes = await readBounded(join(directory, "publication.json"), MAX_DESCRIPTION_BYTES);
    return bytes && readPublication(bytes, publicationId);
  }

  /** Pass an admitted, checked release from the publisher. Its graph becomes readable after all objects are present. */
  async publish(workId: string, publication: Publication): Promise<void> {
    const publicationId = publication.publicationId;
    const directory = this.#releaseDirectory(workId, publicationId);
    const bytes = new Uint8Array(publication.descriptionBytes);
    const { graph, objects } = readPublication(bytes, publicationId);
    if (graph.artifact_id !== publication.artifactId) throw new Error("Mismatched choice graph artifact");
    for (const object of objects.values()) {
      const graphBytes = publication.object(object.id);
      if (!graphBytes) throw new Error("Missing choice graph object");
      checkGraphObject(graphBytes, object);
      await putImmutable(join(directory, "objects", `${object.id}.cbor`), graphBytes);
    }
    await putImmutable(join(directory, "publication.json"), bytes);
  }

  /** The caller derives the map from that account's confirmed server session. The decoder verifies shape and identity. */
  async recordReaderMap(scope: ReaderMapScope, map: ReaderMapV1): Promise<void> {
    const { workId, publicationId, accountId, sessionId, cursor } = scope;
    const directory = this.#releaseDirectory(workId, publicationId);
    const path = this.#mapPath(directory, accountId, sessionId, cursor);
    const bytes = new TextEncoder().encode(JSON.stringify(map));
    const description = await this.#readPublication(directory, publicationId);
    if (!description) throw new Error("Choice graph publication is not registered");
    checkMap(bytes, description.graph.artifact_id, cursor);
    await putImmutable(path, bytes);
  }

  async handle(request: Request, authorize: AuthorizeGraph): Promise<Response | undefined> {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith(ROUTE)) return undefined;
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
    let parts: string[];
    try {
      parts = pathname.slice(ROUTE.length).split("/").map(decodeURIComponent);
    } catch (error) {
      if (error instanceof URIError) return missing();
      throw error;
    }
    const [workId, publicationId, kind, objectOrSession, cursor] = parts;
    if (!scopeId(workId) || !isDigest(publicationId)) return missing();
    const directory = this.#releaseDirectory(workId, publicationId);
    if (kind === "author" && (parts.length === 3 || (parts.length === 4 && isDigest(objectOrSession)))) {
      const grant = await authorize(request, { kind, workId, publicationId });
      if (grant?.kind !== "author") return missing();
      const description = await this.#readPublication(directory, publicationId);
      if (!description) return missing();
      if (objectOrSession === undefined) {
        return payload(new TextEncoder().encode(JSON.stringify(description.graph)), "application/json");
      }
      const object = description.objects.get(objectOrSession);
      if (!object) return missing();
      const data = await readBounded(join(directory, "objects", `${object.id}.cbor`), object.bytes);
      if (!data) return missing();
      checkGraphObject(data, object);
      return payload(data, "application/octet-stream");
    }
    if (kind === "reader" && parts.length === 5 && scopeId(objectOrSession) && commitId(cursor)) {
      const grant = await authorize(request, { kind, workId, publicationId, sessionId: objectOrSession, cursor });
      if (grant?.kind !== "reader" || !scopeId(grant.accountId)) return missing();
      const path = this.#mapPath(directory, grant.accountId, objectOrSession, cursor);
      const description = await this.#readPublication(directory, publicationId);
      if (!description) return missing();
      const data = await readBounded(path, MAX_MAP_BYTES);
      if (!data) return missing();
      checkMap(data, description.graph.artifact_id, cursor);
      return payload(data, "application/json");
    }
    return missing();
  }
}
