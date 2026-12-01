import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AuthoringError, LibraryQuotaExceeded, LibraryUnavailable, loadAuthoring, type PostgresStore } from "@rezics/narrata/server";
import { CborError, ProtocolError } from "@rezics/narrata/storage";
import { z } from "zod";
import { ChoiceGraphService, GraphWriteConflict } from "../../../services/choice-graph/src/index.ts";
import { ReferenceGraphStore } from "../../../services/choice-graph/src/files.ts";
import { hostedBookChapterIdPattern, hostedBookProvider, optionLabelPrefix } from "../src/hosted-book/catalogue.ts";
import {
  createHostedBookAuthoring, hostedBookChapterRevision, hostedBookId, hostedBookLanguages,
  HostedBookAuthoringError, type HostedBookDraft, type HostedBookEdition, type HostedBookLanguage,
} from "./hosted-book-source.ts";
import { openHostedBookStorage } from "./hosted-book-storage.ts";

const apiPrefix = "/hosted-book-api/";
const graphPrefix = "/choice-graph/v1/";
const sessionLimit = 64;
const jsonLimit = 64 * 1024;
const storeMessageLimit = 32 * 1024 * 1024;
const utf8 = new TextDecoder("utf-8", { fatal: true });

interface Session {
  readonly accountId: string;
  readonly author: boolean;
  readonly execution: string;
  readonly library: Uint8Array;
  readonly store: PostgresStore;
}

const language = z.enum(hostedBookLanguages);
const chapterId = z.string().regex(hostedBookChapterIdPattern);
const artifactId = z.string().regex(/^artifact:[0-9a-f]{64}$/);
const contentRequest = z.object({
  artifactId, language,
  items: z.array(z.object({
    kind: z.enum(["body", "label"]), provider: z.string().min(1).max(32), key: z.string().min(1).max(256),
  })).max(256),
});
const captureRequest = z.object({ artifactId, cursor: z.string().regex(/^commit:[0-9a-f]{64}$/) });

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function checked<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new RequestError(400, "Invalid hosted book request");
  return result.data;
}

function sameOrigin(request: IncomingMessage): boolean {
  const authority = request.headers.host;
  if (!authority || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(authority)) return false;
  return request.headers.origin === `http://${authority}`;
}

function cookie(request: IncomingMessage, sessionCookie: string): string | undefined {
  for (const field of request.headers.cookie?.split(";") ?? []) {
    const entry = field.trim();
    if (entry.startsWith(`${sessionCookie}=`)) {
      const value = entry.slice(sessionCookie.length + 1);
      return /^[0-9a-f]{64}$/.test(value) ? value : undefined;
    }
  }
  return undefined;
}

async function readBody(request: IncomingMessage, maximum: number): Promise<Uint8Array> {
  const advertised = request.headers["content-length"];
  if (advertised !== undefined && Number(advertised) > maximum) throw new RequestError(413, "Hosted book request is too large");
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    if (!(chunk instanceof Uint8Array)) throw new RequestError(400, "Invalid request body");
    length += chunk.byteLength;
    if (length > maximum) throw new RequestError(413, "Hosted book request is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function requireMediaType(request: IncomingMessage, expected: string): void {
  if (request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== expected) {
    throw new RequestError(415, "Unsupported hosted book request media type");
  }
}

async function jsonBody(request: IncomingMessage): Promise<unknown> {
  requireMediaType(request, "application/json");
  const body = await readBody(request, jsonLimit);
  try { return JSON.parse(utf8.decode(body)); }
  catch { throw new RequestError(400, "Invalid hosted book JSON"); }
}

function send(response: ServerResponse, status: number, type?: string, bytes?: Uint8Array): void {
  response.setHeader("Cache-Control", "private, no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (type) response.setHeader("Content-Type", type);
  if (bytes) response.setHeader("Content-Length", bytes.length);
  response.writeHead(status).end(bytes);
}

function json(response: ServerResponse, status: number, value: unknown): void {
  send(response, status, "application/json", Buffer.from(JSON.stringify(value)));
}

function identity(edition: HostedBookEdition) {
  return {
    artifactId: edition.publication.artifactId, publicationId: edition.publication.publicationId,
    revision: edition.revision, workId: hostedBookId, namesId: edition.publication.description.names ?? null,
  };
}

function snapshot(edition: HostedBookEdition, locale: HostedBookLanguage, id: string) {
  const document = edition.documents[locale][id];
  return document ? { document, revision: hostedBookChapterRevision(edition.revision, locale, id) } : undefined;
}

function draftSnapshot(draft: HostedBookDraft, chapter: "quay" | null) {
  if (chapter === null) return draft;
  return { revision: draft.revision, documents: {
    en: { quay: draft.documents.en.quay },
    "zh-Hans": { quay: draft.documents["zh-Hans"].quay },
  } };
}

function content(edition: HostedBookEdition, request: z.infer<typeof contentRequest>) {
  const labels = edition.labels[request.language];
  return request.items.map(item => {
    if (item.provider !== hostedBookProvider) return { status: "unavailable" };
    if (item.kind === "body") {
      const chapter = chapterId.safeParse(item.key);
      const localized = chapter.success && snapshot(edition, request.language, chapter.data);
      if (localized) return { status: "document", ...localized };
    } else {
      const key = item.key.startsWith(optionLabelPrefix)
        ? edition.optionLabelKeys.get(item.key.slice(optionLabelPrefix.length))
        : item.key;
      const text = key && Object.hasOwn(labels, key) ? labels[key] : undefined;
      if (text !== undefined) return { status: "ok", revision: `${hostedBookId}:${edition.revision}:${request.language}`, payload: { text } };
    }
    return { status: "unavailable" };
  });
}

/** Local reference authentication and HTTP wiring. REZICS supplies its own session and storage ports. */
export async function createHostedBookHost(chapters?: number, preview: "standalone" | "storybook" = "standalone") {
  const sessionCookie = preview === "storybook" ? "narrata_storybook_hosted_book" : "narrata_hosted_book";
  const temporary = fileURLToPath(new URL("../../../.temp/", import.meta.url));
  await mkdir(temporary, { recursive: true });
  const directory = await mkdtemp(join(temporary, "hosted-book-"));
  const author = await createHostedBookAuthoring(chapters);
  const graph = new ChoiceGraphService(new ReferenceGraphStore(join(directory, "graphs")));
  const storage = await openHostedBookStorage(join(directory, "saves")).catch(error => { author.close(); throw error; });
  const engine = await loadAuthoring();
  try { await graph.publish(hostedBookId, author.current().publication); }
  catch (error) { author.close(); await storage.close(); throw error; }

  const sessions = new Map<string, Session>();
  let creating = 0;
  let closing: Promise<void> | undefined;

  async function beginSession(response: ServerResponse, existing: Session | undefined): Promise<void> {
    if (existing) {
      json(response, 200, { execution: existing.execution, library: Array.from(existing.library), author: existing.author });
      return;
    }
    if (sessions.size + creating >= sessionLimit) throw new RequestError(503, "The local reference host has reached its account limit");
    creating++;
    const accountId = randomUUID();
    try {
      const { id, store } = await storage.create(accountId, hostedBookId);
      const token = randomBytes(32).toString("hex");
      const session = { accountId, execution: `execution:${randomUUID().replaceAll("-", "")}`, author: sessions.size === 0, library: id, store };
      sessions.set(token, session);
      response.setHeader("Set-Cookie", `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Strict`);
      json(response, 200, { execution: session.execution, library: Array.from(id), author: session.author });
    } finally { creating--; }
  }

  function editionFor(artifact: string) {
    const edition = author.edition(artifact);
    if (!edition) throw new RequestError(404, "Book edition unavailable");
    return edition;
  }

  async function capture(session: Session, query: z.infer<typeof captureRequest>) {
    const edition = editionFor(query.artifactId);
    const evolution = engine.createEvolution();
    try {
      await evolution.registerPublication(edition.publication);
      await evolution.connectStore(session.execution, session.store);
      const visits = await evolution.visits().catch(error => {
        if (error instanceof AuthoringError && ["save", "stale_input", "invalid_save"].includes(error.code)) {
          throw new RequestError(409, "The requested reader position is not confirmed");
        }
        throw error;
      });
      try {
        const [source] = visits.report().sources;
        if (source?.cursor !== query.cursor || source.artifact_id !== query.artifactId) {
          throw new RequestError(409, "The requested reader position is not confirmed");
        }
        const map = visits.readerMap(edition.publication);
        await graph.recordReaderMap({
          workId: hostedBookId, publicationId: edition.publication.publicationId,
          accountId: session.accountId, sessionId: session.execution, cursor: query.cursor,
        }, map);
      } finally { visits.free(); }
      return identity(edition);
    } finally { await evolution.close(); }
  }

  async function serveGraph(request: IncomingMessage, response: ServerResponse, url: URL, session: Session | undefined) {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      send(response, 405);
      return;
    }
    const result = await graph.handle(new Request(url), (_request, access) => {
      if (!session || access.workId !== hostedBookId) return null;
      if (access.kind === "author") {
        const current = access.publicationId === author.current().publication.publicationId;
        return session.author || current ? { kind: "author" } : null;
      }
      return access.sessionId === session.execution ? { kind: "reader", accountId: session.accountId } : null;
    });
    if (!result) return send(response, 404);
    send(response, result.status, result.headers.get("Content-Type") ?? undefined, new Uint8Array(await result.arrayBuffer()));
  }

  async function serveApi(request: IncomingMessage, response: ServerResponse, url: URL, session: Session | undefined) {
    const route = url.pathname.slice(apiPrefix.length);
    if (request.method === "GET" && route === "catalogue") {
      return json(response, 200, { ...identity(author.current()), toc: author.toc, languages: hostedBookLanguages });
    }
    if (request.method === "GET" && route === "chapter") {
      const locale = checked(language, url.searchParams.get("language"));
      const id = checked(chapterId, url.searchParams.get("id"));
      const artifact = url.searchParams.get("artifact");
      const edition = artifact === null ? author.current() : editionFor(checked(artifactId, artifact));
      const localized = snapshot(edition, locale, id);
      if (!localized) throw new RequestError(404, "Chapter unavailable");
      return json(response, 200, localized);
    }
    if (request.method === "POST" && !sameOrigin(request)) throw new RequestError(403, "Hosted book writes require the local origin");
    if (request.method === "POST" && route === "session") {
      await readBody(request, 0);
      return beginSession(response, session);
    }
    if (!session) throw new RequestError(401, "Open a hosted book session first");
    if (route === "draft" || route === "insert" || route === "publish") {
      if (!session.author) throw new RequestError(403, "The hosted book author role is required");
      const chapter = url.searchParams.get("chapter");
      if (chapter !== null && chapter !== "quay") throw new RequestError(400, "Only the quay chapter is editable in this demo");
      if (request.method === "GET" && route === "draft") return json(response, 200, draftSnapshot(author.draft(), chapter));
      if (request.method === "POST" && route === "insert") {
        return json(response, 200, draftSnapshot(author.insertSelector(await jsonBody(request)), chapter));
      }
      if (request.method === "POST" && route === "publish") {
        const published = await author.publish(await jsonBody(request), ({ publication }) => graph.publish(hostedBookId, publication));
        return json(response, 200, identity(published));
      }
    }
    const program = /^program\/([0-9a-f]{64})\/([0-9a-f]{64})$/.exec(route);
    if (request.method === "GET" && program?.[1] && program[2]) {
      const publication = editionFor(`artifact:${program[1]}`).publication;
      const object = publication.description.objects.find(reference => reference.object_id === program[2]);
      if (!object || (object.role !== "manifest" && object.role !== "chunk" && object.role !== "names")) {
        throw new RequestError(404, "Program object unavailable");
      }
      const data = publication.object(object.object_id);
      if (!data) throw new RequestError(404, "Program object unavailable");
      return send(response, 200, "application/cbor", data);
    }
    if (request.method !== "POST") return send(response, 404);
    if (route === "load" || route === "persist") {
      requireMediaType(request, "application/cbor");
      const body = await readBody(request, storeMessageLimit);
      const reply = await (route === "load" ? session.store.load(body) : session.store.persist(body));
      return send(response, 200, "application/cbor", reply);
    }
    if (route === "content") {
      const query = checked(contentRequest, await jsonBody(request));
      return json(response, 200, content(editionFor(query.artifactId), query));
    }
    if (route === "map") return json(response, 200, await capture(session, checked(captureRequest, await jsonBody(request))));
    send(response, 404);
  }

  return {
    async handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const isGraph = url.pathname.startsWith(graphPrefix);
      if (!isGraph && !url.pathname.startsWith(apiPrefix)) return false;
      const token = cookie(request, sessionCookie);
      const session = token ? sessions.get(token) : undefined;
      try {
        if (isGraph) await serveGraph(request, response, url, session);
        else await serveApi(request, response, url, session);
      } catch (error) {
        if (error instanceof HostedBookAuthoringError) json(response, error.status, { error: error.message, diagnostics: error.diagnostics });
        else if (error instanceof RequestError) {
          if (error.status === 413) response.setHeader("Connection", "close");
          json(response, error.status, { error: error.message });
        } else if (error instanceof LibraryQuotaExceeded) json(response, 413, { error: "The hosted book save quota is full" });
        else if (error instanceof LibraryUnavailable) json(response, 404, { error: "The hosted book save is unavailable" });
        else if (error instanceof GraphWriteConflict) json(response, 409, { error: "A different graph record already exists" });
        else if (error instanceof CborError || error instanceof ProtocolError) json(response, 400, { error: "Invalid hosted book save request" });
        else {
          console.error("Hosted book reference request failed", error);
          json(response, 500, { error: "The hosted book reference host failed" });
        }
      }
      return true;
    },
    close(): Promise<void> {
      if (closing) return closing;
      sessions.clear();
      author.close();
      return closing = storage.close();
    },
  };
}
