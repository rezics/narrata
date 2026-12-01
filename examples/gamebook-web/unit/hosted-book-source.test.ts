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

function anchors(episode: Awaited<ReturnType<Book["inspect"]>>) {
  return episode.page.flatMap(item => "unit" in item.content ? [item.content.first] : []);
}

test("a save in a nested detour returns through both chapters in reading order", async () => {
  const author = await createHostedBookAuthoring();
  try {
    const draft = author.insertSelector(insert);
    const edition = await author.publish({ expectedRevision: draft.revision });
    const reader = await openEpisode(edition);
    const reopened = await openEpisode(edition);
    try {
      await select(reader, "visit");
      await select(reader, "enter-signal");
      const detached = await reader.inspect();
      assert.equal(detached.view.frames.length, 3);
      assert.deepEqual(anchors(detached), ["signal-opening"]);

      await reopened.restore(await reader.exportSave());
      assert.equal((await reopened.inspect()).view.cursor, detached.view.cursor);
      await select(reopened, "signal-help");
      const inHold = await reopened.inspect();
      assert.equal(inHold.view.frames.length, 2);
      assert.deepEqual(anchors(inHold), ["signal-closing", "hold-resumed"]);

      await select(reopened, "leave-hold");
      const onQuay = await reopened.inspect();
      assert.equal(onQuay.view.frames.length, 1);
      assert.deepEqual(anchors(onQuay), ["hold-closing", "quay-remainder"]);
      assert.equal(onQuay.view.interaction.kind, "choose");
      assert.deepEqual(onQuay.view.interaction.options.map(option => option.key), ["vouch", "leave"]);
    } finally {
      await reopened.close();
      await reader.close();
    }
  } finally { author.close(); }
});

test("generated chapters share a shape and each returns to the same quay paragraph", async () => {
  const author = await createHostedBookAuthoring();
  try {
    for (const chapter of ["pilot", "tide", "workshop", "records"] as const) {
      const episode = author.current();
      const reader = await openEpisode(episode);
      try {
        await select(reader, `enter-${chapter}`);
        const detour = await reader.inspect();
        assert.equal(detour.view.frames.length, 2);
        assert.deepEqual(anchors(detour), [`${chapter}-opening`]);
        assert.equal(detour.view.interaction.kind, "choose");
        for (const lang of ["en", "zh-Hans"] as const) {
          const marker = episode.documents[lang][chapter].doc.content.find(block => block.attrs.id === `${chapter}-choice`);
          assert.ok(marker);
          assert.equal(chapterChoicePointId(marker), detour.view.interaction.choice_point);
        }
        await select(reader, `${chapter}-leave`);
        const returned = await reader.inspect();
        assert.deepEqual(anchors(returned), [`${chapter}-closing`, "quay-remainder"]);
      } finally { await reader.close(); }
    }
  } finally { author.close(); }
});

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
