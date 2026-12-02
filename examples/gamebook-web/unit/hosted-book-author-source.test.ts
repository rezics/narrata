import assert from "node:assert/strict";
import { test } from "node:test";
import { exportCheckedAuthorSource, publishedChoiceLabels } from "../scripts/hosted-book-author-source.ts";
import { createHostedBookAuthoring } from "../scripts/hosted-book-source.ts";

test("the editable Harbor Lights source reproduces the release and identifies each passage's anchors", async () => {
  const author = await createHostedBookAuthoring();
  try {
    const initial = author.current();
    const initialSource = author.checkedSource();
    const draft = author.insertSelector({ expectedRevision: 1, afterBlockId: "quay-remainder" });
    assert.deepEqual(author.checkedSource(), initialSource);
    const edition = await author.publish({ expectedRevision: draft.revision });
    const source = author.checkedSource();
    const exported = await exportCheckedAuthorSource(source, initial.publication);
    const seed = JSON.parse(exported);

    assert.equal(seed.publicationId, edition.publication.publicationId);
    assert.equal(seed.artifactId, edition.publication.artifactId);
    assert.equal(seed.previousPublicationId, initial.publication.publicationId);
    assert.deepEqual(seed.languages, ["en", "zh-Hans"]);
    assert.deepEqual(Object.keys(seed.chapters).sort(), ["hold", "pilot", "quay", "records", "signal", "tide", "workshop"]);
    const finish = seed.outline.units.quay.markers["quay-finish"];
    assert.ok(finish);
    assert.deepEqual(seed.chapters.quay.map(({ key, anchors }: { key: string; anchors: string[] }) => [key, anchors]), [
      ["quay", ["quay-opening", "quay-visit"]],
      ["remainder", ["quay-remainder", "quay-finish"]],
    ]);
    const remainder = seed.chapters.quay[1];
    assert.deepEqual(remainder.choicePointIds, [finish]);
    const records = seed.records.map(({ json }: { json: string }) => JSON.parse(json));
    const record = records.find((row: { kind: string; payload: { id?: string } }) =>
      row.kind === "choice_point" && row.payload.id === finish);
    assert.equal(record.node, remainder.nodeId);
    assert.equal(record.payload.placement, "quay-finish");
    assert.deepEqual(record.payload.options[0].visible_if, { kind: "read", scope: "shared", name: "trust" });
    assert.deepEqual(publishedChoiceLabels(source, edition.optionLabelKeys)[remainder.nodeId], [
      { optionId: record.payload.options[0].id, labelKey: "option.vouch" },
      { optionId: record.payload.options[1].id, labelKey: "option.leave" },
    ]);
    assert.equal(await exportCheckedAuthorSource(author.checkedSource(), initial.publication), exported);
    await assert.rejects(
      exportCheckedAuthorSource({ ...source, publicationId: initial.publication.publicationId }, initial.publication),
      /did not reproduce their checked release/,
    );
  } finally { author.close(); }
});
