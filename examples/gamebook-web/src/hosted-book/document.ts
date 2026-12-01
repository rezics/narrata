import { nativeContentOutline, type NativeDocument } from "@rezics/narrata/content/native";

type Json = null | boolean | number | string | readonly Json[] | JsonObject;
interface JsonObject { readonly [key: string]: Json }

interface ChapterMark {
  readonly type: string;
  readonly attrs?: JsonObject;
}

export interface ChapterNode {
  readonly type: string;
  readonly attrs?: JsonObject;
  readonly content?: readonly ChapterNode[];
  readonly marks?: readonly ChapterMark[];
  readonly text?: string;
}

export interface ChapterBlock extends ChapterNode {
  readonly attrs: JsonObject & { readonly id: string };
}

export interface ChapterDocument {
  readonly version: "rezics-document-v1";
  readonly profile: "blocks";
  readonly doc: { readonly type: "doc"; readonly content: readonly ChapterBlock[] };
}

export interface ChapterRevision {
  readonly revision: string;
  readonly document: ChapterDocument;
}

const markerDefinition = "narrata-choice";
const markerVersion = "1";
const choicePointPattern = /^choice-point:[0-9a-f]{32}$/;
const anchorPattern = /^[ -~]{1,128}$/;
const maxBlocks = 4_096;
const maxJsonValues = 65_536;
const maxJsonDepth = 48;
const maxStringUnits = 1_048_576;
const topLevelBlocks = new Set([
  "paragraph", "heading", "blockquote", "bulletList", "orderedList", "taskList", "codeBlock", "horizontalRule",
  "footnoteDefinition", "table", "image", "media", "extensionBlock",
]);
const extensionBlockKeys = new Set(["id", "lang", "dir", "definition", "version", "payload", "fallback"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

function isJsonObject(value: Json | undefined): value is JsonObject {
  return isObject(value);
}

function copyBoundedJson(value: unknown): Json {
  let remainingValues = maxJsonValues;
  let remainingStringUnits = maxStringUnits;
  function countString(value: string): string {
    remainingStringUnits -= value.length;
    if (remainingStringUnits < 0) throw new Error("Chapter document exceeds its text budget");
    return value;
  }
  function copy(value: unknown, depth: number): Json {
    if (--remainingValues < 0 || depth > maxJsonDepth) throw new Error("Chapter document exceeds its JSON budget");
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") return countString(value);
    if (Array.isArray(value)) {
      if (value.length > remainingValues) throw new Error("Chapter document exceeds its JSON budget");
      return Object.freeze(Array.from(value, child => copy(child, depth + 1)));
    }
    if (isObject(value)) {
      const keys = Object.keys(value);
      if (keys.length > remainingValues) throw new Error("Chapter document exceeds its JSON budget");
      return Object.freeze(Object.fromEntries(keys.map(key => [countString(key), copy(value[key], depth + 1)])));
    }
    throw new Error("Chapter document must contain JSON values");
  }
  return copy(value, 0);
}

function isMark(value: Json): value is JsonObject & ChapterMark {
  return isJsonObject(value) && typeof value.type === "string" &&
    (value.attrs === undefined || isJsonObject(value.attrs));
}

function isNode(value: Json): value is JsonObject & ChapterNode {
  if (!isJsonObject(value) || typeof value.type !== "string" || !value.type) return false;
  const { attrs, content, marks, text } = value;
  if (attrs !== undefined && !isJsonObject(attrs)) return false;
  if (content !== undefined && !(Array.isArray(content) && content.every(isNode))) return false;
  if (marks !== undefined && !(Array.isArray(marks) && marks.every(isMark))) return false;
  if (value.type === "text" ? typeof text !== "string" || !text : text !== undefined) return false;
  if (value.type === "extensionBlock" || value.type === "extensionInline") {
    return attrs !== undefined && typeof attrs.id === "string" && !!attrs.id &&
      typeof attrs.definition === "string" && !!attrs.definition &&
      typeof attrs.version === "string" && !!attrs.version && typeof attrs.fallback === "string" &&
      Object.hasOwn(attrs, "payload") && content === undefined &&
      (value.type === "extensionInline" || (Object.keys(value).length === 2 &&
        Object.keys(attrs).every(key => extensionBlockKeys.has(key))));
  }
  return true;
}

export function chapterChoicePointId(block: ChapterBlock): string | undefined {
  const { definition, version, payload } = block.attrs;
  if (block.type !== "extensionBlock" || definition !== markerDefinition || version !== markerVersion) return undefined;
  if (!isJsonObject(payload) || Object.keys(payload).length !== 1 ||
      typeof payload.choicePointId !== "string" || !choicePointPattern.test(payload.choicePointId)) {
    throw new Error("Invalid Narrata chapter choice marker");
  }
  return payload.choicePointId;
}

/** Check the Gamebook projection of a Blocks document. The source host owns full profile validation. */
export function parseChapterDocument(input: unknown): ChapterDocument {
  const snapshot = copyBoundedJson(input);
  if (!isJsonObject(snapshot) || Object.keys(snapshot).length !== 3 || snapshot.version !== "rezics-document-v1" ||
      snapshot.profile !== "blocks" || !isJsonObject(snapshot.doc) || Object.keys(snapshot.doc).length !== 2 ||
      snapshot.doc.type !== "doc" || !Array.isArray(snapshot.doc.content) || !snapshot.doc.content.length ||
      snapshot.doc.content.length > maxBlocks) {
    throw new Error("Invalid Blocks chapter document");
  }
  const anchors = new Set<string>();
  function collectAnchors(node: ChapterNode): void {
    const id = node.attrs?.id;
    if (id !== undefined) {
      if (typeof id !== "string" || !id || id.length > 256 || anchors.has(id)) {
        throw new Error("Invalid or duplicate chapter anchor");
      }
      anchors.add(id);
    }
    node.content?.forEach(collectAnchors);
  }
  const content = snapshot.doc.content.map((value: Json): ChapterBlock => {
    if (!isNode(value) || !topLevelBlocks.has(value.type) || typeof value.attrs?.id !== "string" ||
        !anchorPattern.test(value.attrs.id)) {
      throw new Error("Invalid chapter block or top-level anchor");
    }
    collectAnchors(value);
    const block = Object.freeze({ ...value, attrs: Object.freeze({ ...value.attrs, id: value.attrs.id }) });
    chapterChoicePointId(block);
    return block;
  });
  return Object.freeze({ version: snapshot.version, profile: snapshot.profile,
    doc: Object.freeze({ type: "doc", content: Object.freeze(content) }) });
}

function placeBlock(document: ChapterDocument, content: ChapterBlock[], block: ChapterBlock, beforeBlockId?: string): ChapterDocument {
  const index = beforeBlockId === undefined ? content.length : content.findIndex(candidate => candidate.attrs.id === beforeBlockId);
  if (index === -1) throw new Error("Unknown chapter block insertion point");
  content.splice(index, 0, block);
  return parseChapterDocument({ ...document, doc: { ...document.doc, content } });
}

export function insertChoiceMarker(document: ChapterDocument, marker: {
  readonly blockId: string;
  readonly choicePointId: string;
  readonly fallback: string;
  readonly beforeBlockId?: string;
}): ChapterDocument {
  const block: ChapterBlock = { type: "extensionBlock", attrs: {
    id: marker.blockId, definition: markerDefinition, version: markerVersion,
    payload: { choicePointId: marker.choicePointId }, fallback: marker.fallback,
  } };
  return placeBlock(document, [...document.doc.content], block, marker.beforeBlockId);
}

export function moveChapterBlock(document: ChapterDocument, blockId: string, beforeBlockId?: string): ChapterDocument {
  const index = document.doc.content.findIndex(block => block.attrs.id === blockId);
  const block = document.doc.content[index];
  if (!block) throw new Error("Unknown chapter block");
  if (blockId === beforeBlockId) return document;
  const remaining = [...document.doc.content];
  remaining.splice(index, 1);
  return placeBlock(document, remaining, block, beforeBlockId);
}

function fallbackText(node: ChapterNode): string {
  switch (node.type) {
    case "text": return node.text ?? "";
    case "hardBreak": return "\n";
    case "mention": return "@";
    case "footnoteReference": return typeof node.attrs?.label === "string" ? `[^${node.attrs.label}]` : "";
    case "extensionBlock": case "extensionInline":
      return typeof node.attrs?.fallback === "string" ? node.attrs.fallback : "";
    case "image": return typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
    case "media": return typeof node.attrs?.caption === "string" ? node.attrs.caption : "";
    case "paragraph": case "heading": case "codeBlock": case "ruby":
      return (node.content ?? []).map(fallbackText).join("");
    default: return (node.content ?? []).map(fallbackText).join("\n");
  }
}

/** Project the exact snapshot after the host has authorized access to its revision. */
export function toNativeChapter(snapshot: ChapterRevision, expectedRevision: string): NativeDocument<ChapterBlock> {
  if (typeof expectedRevision !== "string" || !expectedRevision || snapshot.revision !== expectedRevision) {
    throw new Error("Chapter document revision does not match");
  }
  const document = parseChapterDocument(snapshot.document);
  return { revision: expectedRevision, blocks: document.doc.content.map(value => {
    const id = value.attrs.id;
    const choicePoint = chapterChoicePointId(value);
    return choicePoint === undefined ? { id, text: fallbackText(value), value } : { id, choicePoint };
  }) };
}

export function chapterContentOutline(provider: string, units: Readonly<Record<string, NativeDocument<ChapterBlock>>>) {
  return nativeContentOutline(provider, units);
}
