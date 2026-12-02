import { loadAuthoring, type ContentRef, type Publication, type Segment } from "@rezics/narrata/server";
import { hostedBookId, hostedBookLanguages, type HostedBookCheckedSource } from "./hosted-book-source.ts";

interface PassageRange {
  readonly package: string;
  readonly graph: string;
  readonly key: string;
  readonly nodeId: string;
  readonly unit: ContentRef;
  readonly anchors: readonly string[];
  readonly choicePointIds: readonly string[];
}

export function publishedChoiceLabels(
  source: HostedBookCheckedSource,
  labelKeys: ReadonlyMap<string, string>,
) {
  const points = new Map(source.records.flatMap(record =>
    record.kind === "choice_point" ? [[record.payload.id, record.payload.options] as const] : []));
  const byNode: Record<string, { optionId: string; labelKey: string }[]> = {};
  for (const record of source.records) {
    if (record.kind !== "node" || !record.payload.id || !record.choice_order?.length) continue;
    const rows = record.choice_order.flatMap(id => {
      const options = points.get(id);
      if (!options) throw new Error("The checked passage is missing a choice point");
      return options.flatMap(({ id: optionId }) => {
        const labelKey = optionId && labelKeys.get(optionId);
        return optionId && labelKey ? [{ optionId, labelKey }] : [];
      });
    });
    if (rows.length) byNode[record.payload.id] = rows;
  }
  return byNode;
}

function passageRanges(source: HostedBookCheckedSource) {
  const byChapter = new Map<string, PassageRange[]>();
  for (const record of source.records) {
    if (record.kind !== "node" || record.payload.type_id !== "narrata.passage") continue;
    // The checked record set was validated with the SDK's passage schema.
    const { body } = record.payload.data as { body?: Segment | null };
    const nodeId = record.payload.id;
    if (!body || body.unit.provider !== source.outline.provider) continue;
    const chapter = body.unit.key;
    const blocks = source.outline.units[chapter]?.blocks;
    if (!nodeId || !blocks?.length) throw new Error("The authoring fixture is missing a passage identity or outline");
    const first = body.first == null ? 0 : blocks.indexOf(body.first);
    const last = body.last == null ? blocks.length - 1 : blocks.indexOf(body.last);
    if (first < 0 || last < first) throw new Error("The authoring fixture has an invalid passage range");
    const ranges = byChapter.get(chapter) ?? [];
    ranges.push({
      package: record.package, graph: record.graph, key: record.key, nodeId, unit: body.unit,
      anchors: blocks.slice(first, last + 1), choicePointIds: record.choice_order ?? [],
    });
    byChapter.set(chapter, ranges);
  }
  return Object.fromEntries(byChapter);
}

/** Export server-owned author records and verify the emitted bytes can recreate the checked release. */
export async function exportCheckedAuthorSource(source: HostedBookCheckedSource, previous: Publication) {
  const api = await loadAuthoring();
  const decoder = new TextDecoder();
  const records = source.records.map(input => {
    const checked = api.validateRecord(input);
    if (!checked.complete || !checked.record) throw new Error("The authoring fixture contains an invalid record");
    return { key: checked.record.key, json: decoder.decode(checked.record.bytes) };
  });
  const value = {
    version: 1, workId: hostedBookId, revision: source.revision, languages: hostedBookLanguages,
    publicationId: source.publicationId, artifactId: source.artifactId,
    previousPublicationId: previous.publicationId, previousArtifactId: previous.artifactId,
    outline: source.outline, records, chapters: passageRanges(source),
  };
  const exported = JSON.stringify(value) + "\n";
  const parsed: typeof value = JSON.parse(exported);
  const drafts = api.createDrafts();
  try {
    const encoder = new TextEncoder();
    for (const record of parsed.records) drafts.add(encoder.encode(record.json));
    drafts.addOutline(parsed.outline);
    const { publication, report, records: rebuilt } = drafts.publish({ previous });
    try {
      if (report.status !== "switchable" || publication?.artifactId !== parsed.artifactId
        || publication?.publicationId !== parsed.publicationId) {
        throw new Error("The exported author records did not reproduce their checked release");
      }
      const canonical = new Map(rebuilt.map(record => [record.key, decoder.decode(record.bytes)]));
      if (canonical.size !== parsed.records.length || parsed.records.some(record => canonical.get(record.key) !== record.json)) {
        throw new Error("The rebuilt author records differ from the export");
      }
    } finally { publication?.free(); }
  } finally { drafts.free(); }
  return exported;
}
