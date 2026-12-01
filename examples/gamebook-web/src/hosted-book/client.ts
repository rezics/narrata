import {
  AuthenticatedLibrary, WriteRejected, contentRequests, createOnlineSession, createReader, type ResolveItem,
} from "@rezics/narrata/reader";
import type { ReaderMapV1 } from "@rezics/narrata/reader-map";
import type { ReaderMapLabels } from "@rezics/narrata/reader-map/react";
import { createNativeContentAdapter, type NativeContentResult } from "@rezics/narrata/content/native";
import { z } from "zod";
import type { HostedBookTocEntry } from "../../scripts/hosted-book-source.ts";
import { hostedBookChapterIdPattern, hostedBookChapterIds, hostedBookProvider, optionLabelPrefix } from "./catalogue.ts";
import { parseChapterDocument, toNativeChapter, type ChapterBlock } from "./document.ts";

export const language = z.enum(["en", "zh-Hans"]);
export type Language = z.infer<typeof language>;
const chapterId = z.string().regex(hostedBookChapterIdPattern);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const artifactId = z.string().regex(/^artifact:[0-9a-f]{64}$/);
const edition = z.object({
  artifactId, publicationId: digest, revision: z.number().int().nonnegative(), workId: z.string().min(1),
});
const account = z.object({
  execution: z.string().regex(/^execution:[0-9a-f]{32}$/),
  library: z.array(z.number().int().min(0).max(255)).length(16),
  author: z.boolean(),
});
const title = z.object({ en: z.string(), "zh-Hans": z.string() });
function tocEntry(level: number): z.ZodType<HostedBookTocEntry> {
  const chapter = z.object({ kind: z.literal("chapter"), id: chapterId, title });
  if (level === 0) return chapter;
  const section = z.object({
    kind: z.literal("section"), id: z.string(), title, children: z.array(tocEntry(level - 1)).max(32),
  });
  return z.discriminatedUnion("kind", [chapter, section]);
}
const catalogue = edition.extend({ toc: z.array(tocEntry(6)).max(32), languages: z.array(language).max(2) });
const document = z.unknown().transform(parseChapterDocument);
const snapshot = z.object({ revision: z.string().min(1), document });
const chapters = z.record(chapterId, document).refine(items => hostedBookChapterIds.every(id => Object.hasOwn(items, id)));
const draft = z.object({
  revision: z.number().int().nonnegative(),
  documents: z.object({
    en: chapters,
    "zh-Hans": chapters,
  }),
});
const resolvedContent = z.array(z.discriminatedUnion("status", [
  snapshot.extend({ status: z.literal("document") }),
  z.object({ status: z.literal("ok"), revision: z.string(), payload: z.object({ text: z.string() }) }),
  z.object({ status: z.literal("unavailable") }),
])).max(256);
export const graphFiles = z.object({
  artifact_id: artifactId, format_version: z.literal(1), index_object_id: digest,
  labels: z.array(z.object({
    cluster: z.string().regex(/^cluster:[0-9a-f]{32}$/).transform(id => id.slice(8)),
    object_id: digest,
  })).max(100_000),
});

export type Catalogue = z.infer<typeof catalogue>;
export type Edition = z.infer<typeof edition>;
export type Draft = z.infer<typeof draft>;
export type Account = z.infer<typeof account>;
export type ChapterId = z.infer<typeof chapterId>;

const api = "/hosted-book-api/";
function post(value: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}
async function json<S extends z.ZodType>(schema: S, url: string, options?: RequestInit): Promise<z.output<S>> {
  const response = await fetch(url, { ...options, cache: "no-store" });
  if (!response.ok) {
    const details = z.object({ error: z.string() }).safeParse(await response.json().catch(() => null));
    throw new Error(details.success ? details.data.error : "Request failed (" + response.status + ")");
  }
  return schema.parse(await response.json());
}
async function bytes(url: string, options?: RequestInit): Promise<Uint8Array> {
  const response = await fetch(url, { ...options, cache: "no-store" });
  if (!response.ok) {
    if (url === api + "persist" && response.status === 413) throw new WriteRejected("quota");
    if (url === api + "persist" && [401, 404].includes(response.status)) throw new WriteRejected("unavailable");
    throw new Error("Resource unavailable (" + response.status + ")");
  }
  return new Uint8Array(await response.arrayBuffer());
}
function transport(action: string, value: Uint8Array) {
  return bytes(api + action, {
    method: "POST", headers: { "Content-Type": "application/cbor" }, body: Uint8Array.from(value),
  });
}

export const loadCatalogue = () => json(catalogue, api + "catalogue");
export const openAccount = () => json(account, api + "session", { method: "POST" });
export const loadChapter = (id: ChapterId, lang: Language, artifact: string) =>
  json(snapshot, api + "chapter?" + new URLSearchParams({ id, language: lang, artifact }));
export const loadDraft = () => json(draft, api + "draft");
export const insertSelector = (expectedRevision: number) =>
  json(draft, api + "insert", post({ expectedRevision, afterBlockId: "quay-remainder" }));
export const publish = (expectedRevision: number) => json(edition, api + "publish", post({ expectedRevision }));
export const captureMap = (artifactId: string, cursor: string) => json(edition, api + "map", post({ artifactId, cursor }));
export const graphPath = (workId: string, publicationId: string, ...parts: string[]) =>
  "/choice-graph/v1/" + [workId, publicationId, ...parts].map(encodeURIComponent).join("/");
export const loadGraph = (path: string) => json(graphFiles, path);
export const loadGraphObject = (path: string, object: string) => bytes(path + "/" + digest.parse(object));

function contentKey(item: ResolveItem) {
  const ref = "unit" in item.content ? item.content.unit : item.content;
  return "unit" in item.content
    ? { kind: "body", provider: ref.provider, key: ref.key }
    : { kind: "label", provider: ref.provider, key: ref.key };
}
export async function resolveBookContent(artifact: string, lang: Language, items: readonly ResolveItem[]): Promise<NativeContentResult<ChapterBlock>[]> {
  const result = await json(resolvedContent, api + "content", post({ artifactId: artifact, language: lang, items: items.map(contentKey) }));
  if (result.length !== items.length) throw new Error("Content response did not match the request.");
  return result.map(value => value.status === "document"
    ? { status: "document", document: toNativeChapter(value, value.revision) }
    : value);
}

export async function loadMapLabels(map: ReaderMapV1, lang: Language): Promise<ReaderMapLabels> {
  const options = new Map<string, string>();
  const units = new Map<string, string>();
  const optionRefs = new Map<string, { provider: string; key: string }>();
  for (const edge of map.edges) if (edge.option) {
    optionRefs.set(edge.option, { provider: hostedBookProvider, key: optionLabelPrefix + edge.option });
  }
  for (const source of map.sources) for (const option of source.frontier) {
    if (option.label) optionRefs.set(option.option, option.label);
  }
  const labels = [
    ...[...optionRefs].map(([id, content]) => ({ id, target: options, content })),
    ...map.units.map(unit => ({ id: unit.unit_id, target: units,
      content: { provider: unit.content.provider, key: "chapter." + unit.content.key } })),
  ];
  let offset = 0;
  for (const request of contentRequests(labels.map(({ content }) => ({ content })), {}, 256)) {
    const results = await resolveBookContent(map.artifact_id, lang, request.items);
    for (const result of results) {
      const label = labels[offset++];
      if (label && result.status === "ok" && "text" in result.payload) label.target.set(label.id, result.payload.text);
    }
  }
  return { options, units };
}

export async function openReader(active: Account, lang: Language) {
  const native = createNativeContentAdapter<ChapterBlock>({
    resolve: request => {
      const published = session.getSnapshot().progress?.view.artifact_id;
      if (!published) throw new Error("Reader position unavailable");
      return resolveBookContent(published, language.parse(request.context.realization ?? lang), request.items);
    },
  });
  const library = new AuthenticatedLibrary({
    storeId: Uint8Array.from(active.library),
    store: { load: value => transport("load", value), persist: value => transport("persist", value) },
    release: () => undefined,
    remove: () => Promise.reject(new Error("This reference does not expose library deletion.")),
    clearContent: () => native.clear(),
  });
  const session = createOnlineSession({
    library, execution: active.execution,
    currentArtifact: async () => (await loadCatalogue()).artifactId,
    async loadArtifact(value) {
      const artifact = artifactId.parse(value).slice(9);
      const url = api + "program/" + artifact + "/";
      return { manifest: await bytes(url + artifact), fetchChunk: id => bytes(url + digest.parse(id.slice(7))) };
    },
  });
  try {
    await session.start();
    const controller = createReader(session, native, { online: session, context: { realization: lang } });
    return { controller, native, close: async () => { controller.dispose(); await session.close(); } };
  } catch (error) {
    await session.close();
    throw error;
  }
}
