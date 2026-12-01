import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import markerManifest from "../../../../fixtures/compat/hosted-book-marker-v1/manifest.json" with { type: "json" };
import { chapterContentOutline, chapterChoicePointId, insertChoiceMarker, moveChapterBlock,
  parseChapterDocument, toNativeChapter } from "./document.ts";

function chapter(...content: unknown[]) {
  return { version: "rezics-document-v1", profile: "blocks", doc: { type: "doc", content } };
}

const paragraph = {
  type: "paragraph", attrs: { id: "start", lang: "fr" }, content: [
    { type: "text", text: "Une ", marks: [{ type: "italic" }] },
    { type: "ruby", attrs: { rt: "fleur" }, content: [{ type: "text", text: "花" }] },
    { type: "hardBreak" }, { type: "text", text: "Door" },
  ],
};
const opaque = { type: "extensionBlock", attrs: {
  id: "future", definition: "narrata-choice", version: "2", payload: { arbitrary: ["value", 7, null] },
  fallback: "Other passage",
} };
const choicePointId = "choice-point:4a3f980c6d43498eac798546ae408e5f";

test("preserves chapter values and attaches choices to stable top-level anchors", () => {
  const initial = parseChapterDocument(chapter(paragraph, opaque));
  const withChoice = insertChoiceMarker(initial, { blockId: "decision", choicePointId, fallback: "A choice", beforeBlockId: "future" });
  const moved = moveChapterBlock(withChoice, "decision", "start");
  const roundTrip = parseChapterDocument(JSON.parse(JSON.stringify(moved)));
  const revision = "chapter-3";
  const native = toNativeChapter({ revision, document: roundTrip }, revision);
  assert.deepEqual(native.blocks, [
    { id: "decision", choicePoint: choicePointId },
    { id: "start", text: "Une 花\nDoor", value: paragraph },
    { id: "future", text: "Other passage", value: opaque },
  ]);
  assert.deepEqual(roundTrip.doc.content[0]?.attrs, {
    id: "decision", definition: "narrata-choice", version: "1", payload: { choicePointId }, fallback: "A choice",
  });
  assert.deepEqual(chapterContentOutline("books", { chapter: native }).units.chapter, {
    blocks: ["decision", "start", "future"], markers: { decision: choicePointId },
  });
  assert.deepEqual(initial.doc.content, [paragraph, opaque]);
  assert.throws(() => toNativeChapter({ revision, document: roundTrip }, "chapter-4"), /revision does not match/);
});

test("checks projection limits and malformed choice markers", () => {
  const unrelated = { ...opaque, attrs: { ...opaque.attrs, definition: "another-extension", version: "1" } };
  const preserved = parseChapterDocument(chapter(unrelated));
  assert.equal(chapterChoicePointId(preserved.doc.content[0]!), undefined);
  assert.throws(() => parseChapterDocument(chapter({ ...opaque, attrs: { ...opaque.attrs, version: "1" } })), /choice marker/);
  const active = { ...opaque, attrs: { ...opaque.attrs, version: "1", payload: { choicePointId } } };
  assert.throws(() => parseChapterDocument(chapter({ ...active, marks: [{ type: "italic" }] })), /chapter block/);
  assert.throws(() => parseChapterDocument(chapter(paragraph, paragraph)), /duplicate/);
  assert.throws(() => parseChapterDocument(chapter(paragraph, { type: "blockquote", attrs: { id: "quote" }, content: [paragraph] })), /duplicate/);
  assert.throws(() => parseChapterDocument(chapter({ ...paragraph, attrs: { id: "\n" } })), /anchor/);
  const document = parseChapterDocument(chapter(paragraph));
  assert.throws(() => insertChoiceMarker(document, { blockId: "missing", choicePointId, fallback: "A choice", beforeBlockId: "absent" }), /insertion point/);
  assert.throws(() => insertChoiceMarker(document, { blockId: "start", choicePointId, fallback: "A choice" }), /duplicate/);
  assert.throws(() => parseChapterDocument(chapter({ ...opaque, attrs: { ...opaque.attrs, payload: Infinity } })), /JSON values/);
  assert.throws(() => parseChapterDocument(chapter({ ...opaque, attrs: { ...opaque.attrs, fallback: "a".repeat(1_048_577) } })), /text budget/);
});

const corpus = new URL("../../../../fixtures/compat/hosted-book-marker-v1/", import.meta.url);

for (const [file, { sha256, revision, projection, markers }] of Object.entries(markerManifest.artifacts)) {
  test(`reads the frozen hosted choice marker corpus (${file})`, () => {
    const bytes = readFileSync(new URL(file, corpus));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256);
    const original: unknown = JSON.parse(bytes.toString("utf8"));
    const document = parseChapterDocument(JSON.parse(JSON.stringify(parseChapterDocument(original))));
    assert.deepEqual(document, original);
    const native = toNativeChapter({ revision, document }, revision);
    assert.deepEqual(native.blocks.map(({ value, ...block }, index) => {
      if (block.choicePoint === undefined) assert.deepEqual(value, document.doc.content[index]);
      return block;
    }), projection);
    assert.deepEqual(chapterContentOutline("books", { chapter: native }).units.chapter, {
      blocks: projection.map(block => block.id), markers,
    });
  });
}
