import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { openBook } from "@rezics/narrata/reader";
import { loadAuthoring, type Publication } from "@rezics/narrata/server";
import layout from "../../../fixtures/compat/choice-graph-service-v1/layout.json" with { type: "json" };

export { layout };
export const fixture = new URL("../../../fixtures/compat/publication-v1/", import.meta.url);

export async function fixturePublication() {
  const api = await loadAuthoring();
  const description = await readFile(new URL("publication.json", fixture));
  const publication = await api.readPublication(description, layout.publication_id, reference =>
    readFile(new URL("objects/" + reference.object_id + "." + reference.encoding, fixture)));
  return { api, publication };
}

export function requiredObject(publication: Publication, id: string) {
  const bytes = publication.object(id);
  assert(bytes);
  return bytes;
}

export async function confirmedMap() {
  const { api, publication } = await fixturePublication();
  const book = await openBook({
    execution: "execution:47000000000000000000000000000000",
    manifest: requiredObject(publication, publication.artifactId.slice(9)),
    fetchChunk: async id => requiredObject(publication, id),
  });
  try {
    const evolution = api.createEvolution();
    try {
      await evolution.registerPublication(publication);
      await evolution.restoreSave(await book.exportSave());
      const visits = await evolution.visits();
      try { return { publication, map: visits.readerMap(publication) }; }
      finally { visits.free(); }
    } finally { await evolution.close(); }
  } catch (error) {
    publication.free();
    throw error;
  } finally { await book.close(); }
}
