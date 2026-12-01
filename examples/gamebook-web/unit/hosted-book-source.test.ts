import assert from "node:assert/strict";
import { test } from "node:test";
import { openBook, type Book } from "@rezics/narrata/reader";
import { chapterChoicePointId } from "../src/hosted-book/document.ts";
import { createHostedBookAuthoring, type HostedBookEdition } from "../scripts/hosted-book-source.ts";

const execution = "execution:00112233445566778899aabbccddeeff";
const insert = { expectedRevision: 1, afterBlockId: "quay-remainder" };

function openEpisode(edition: HostedBookEdition): Promise<Book> {
  const { publication } = edition;
  const manifest = publication.object(publication.artifactId.slice("artifact:".length));
  const names = publication.description.names ? publication.object(publication.description.names) : undefined;
  assert.ok(manifest && names);
  return openBook({ execution, manifest, names, fetchChunk: async id => {
    const bytes = publication.object(id);
    assert.ok(bytes);
    return bytes;
  } });
}

async function select(book: Book, key: string): Promise<void> {
  const { view } = await book.inspect();
  assert.equal(view.interaction.kind, "choose");
  const option = view.interaction.options.find(candidate => candidate.key === key);
  assert.ok(option, `Expected ${key}`);
  await book.choose(view.cursor, view.interaction.choice_point, [option.id]);
}

test("a recovered cargo-hold choice returns to the quay and changes the chapter-end options", async () => {
  const author = await createHostedBookAuthoring();
  const draft = author.insertSelector(insert);
  const episode = await author.publish({ expectedRevision: draft.revision });
  const reader = await openEpisode(episode);
  try {
    await select(reader, "visit");
    const checkpoint = await reader.exportSave();
    const reopened = await openEpisode(episode);
    try {
      await reopened.restore(checkpoint);
      const inHold = await reopened.inspect();
      assert.equal(inHold.view.frames.length, 2);
      assert.ok(inHold.page.some(item => "unit" in item.content && item.content.unit.key === "hold"));
      await select(reopened, "help");
      const returned = await reopened.inspect();
      assert.equal(returned.view.frames.length, 1);
      assert.ok(returned.page.some(item => "unit" in item.content && item.content.unit.key === "quay" && item.content.first === "quay-remainder"));
      assert.equal(returned.view.interaction.kind, "choose");
      assert.deepEqual(returned.view.interaction.options.map(option => option.key), ["vouch", "leave"]);
      const marker = episode.documents.en.quay.doc.content.at(-1);
      assert.ok(marker);
      assert.equal(returned.view.interaction.choice_point, chapterChoicePointId(marker));
    } finally { await reopened.close(); }
    const withoutHelp = await openEpisode(episode);
    try {
      await select(withoutHelp, "stay");
      const skipped = (await withoutHelp.inspect()).view.interaction;
      assert.equal(skipped.kind, "choose");
      assert.deepEqual(skipped.options.map(option => option.key), ["leave"]);
    } finally { await withoutHelp.close(); }
  } finally {
    await reader.close();
    author.close();
  }
});

test("inserting a localized chapter-end choice preserves the original ending and live IDs", async () => {
  const author = await createHostedBookAuthoring();
  try {
    const initial = author.current();
    const before = await openEpisode(initial);
    const opening = (await before.inspect()).view.interaction;
    assert.equal(opening.kind, "choose");
    try {
      await select(before, "stay");
      const ending = (await before.inspect()).view.interaction;
      assert.equal(ending.kind, "finished");
      assert.equal(ending.outcome, "ferry");
    } finally { await before.close(); }
    assert.throws(() => author.insertSelector({ ...insert, afterBlockId: "hold-return" }), { status: 400 });
    const draft = author.insertSelector(insert);
    assert.equal(draft.revision, 2);
    assert.throws(() => author.insertSelector(insert), { status: 409 });
    assert.throws(() => author.insertSelector({ ...insert, expectedRevision: 2 }), { status: 409 });
    const english = draft.documents.en.quay.doc.content.at(-1);
    assert.ok(english);
    const choicePointId = chapterChoicePointId(english);
    assert.ok(choicePointId);
    assert.notEqual(choicePointId, opening.choice_point);
    for (const language of ["en", "zh-Hans"] as const) {
      const marker = draft.documents[language].quay.doc.content.at(-1);
      assert.ok(marker);
      assert.equal(marker.attrs.id, "quay-finish");
      assert.equal(marker.attrs.definition, "narrata-choice");
      assert.equal(marker.attrs.version, "1");
      assert.equal(chapterChoicePointId(marker), choicePointId);
      assert.equal(initial.documents[language].quay.doc.content.at(-1)?.attrs.id, "quay-remainder");
    }
    await assert.rejects(author.publish({ expectedRevision: 1 }), { status: 409 });
    await assert.rejects(author.publish({ expectedRevision: 2 }, async () => {
      assert.equal(author.current(), initial);
      throw new Error("Graph registration failed");
    }), /Graph registration failed/);
    assert.equal(author.current(), initial);
    const updated = await author.publish({ expectedRevision: 2 }, async candidate => {
      assert.equal(author.current(), initial);
      assert.notEqual(candidate.publication.artifactId, initial.publication.artifactId);
    });
    assert.equal(author.current(), updated);
    assert.equal(author.edition(initial.publication.artifactId), initial);
    const after = await openEpisode(updated);
    try {
      assert.deepEqual((await after.inspect()).view.interaction, opening);
      await select(after, "stay");
      const choice = (await after.inspect()).view.interaction;
      assert.equal(choice.kind, "choose");
      assert.equal(choice.choice_point, choicePointId);
      assert.deepEqual(choice.options.map(option => option.key), ["leave"]);
      const [ferry] = choice.options;
      assert.ok(ferry && !opening.options.some(option => option.id === ferry.id));
    } finally { await after.close(); }
  } finally { author.close(); }
});
