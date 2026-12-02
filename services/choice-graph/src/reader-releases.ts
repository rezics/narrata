import { dirname, resolve } from "node:path";
import { isDigest, scopeId } from "@rezics/narrata/graph/gateway";
import type { Publication } from "@rezics/narrata/server";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { readBounded } from "./files.ts";
import { decodeChoiceGraphUpload, MAX_UPLOAD_BYTES } from "./upload.ts";

const catalogue = Type.Array(Type.Object({
  workId: Type.String({ minLength: 1, maxLength: 256 }),
  publicationId: Type.String({ pattern: "^[0-9a-f]{64}$" }),
  upload: Type.String({ minLength: 1, maxLength: 2048 }),
}, { additionalProperties: false }), { minItems: 1, maxItems: 16 });

export async function loadReaderReleases(
  path: string,
  register: (workId: string, publication: Publication) => Promise<void>,
) {
  const files = await readBounded(path, 64 * 1024);
  const input: unknown = files && JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(files));
  if (!Value.Check(catalogue, input)) throw new Error("Invalid hosted reader release list");
  const releases = new Map<string, Map<string, Publication>>();
  const close = () => {
    for (const work of releases.values()) for (const publication of work.values()) publication.free();
    releases.clear();
  };
  try {
    for (const { workId, publicationId, upload } of input) {
      if (!scopeId(workId) || !isDigest(publicationId)) throw new Error("Invalid hosted reader release");
      let work = releases.get(workId);
      if (!work) releases.set(workId, work = new Map());
      if (work.has(publicationId)) throw new Error("Duplicate hosted reader release");
      const bytes = await readBounded(resolve(dirname(path), upload), MAX_UPLOAD_BYTES);
      if (!bytes) throw new Error("Hosted reader publication upload is missing");
      const publication = await decodeChoiceGraphUpload(bytes, publicationId);
      work.set(publicationId, publication);
      await register(workId, publication);
    }
    return { publication: (workId: string, id: string) => releases.get(workId)?.get(id), close };
  } catch (error) {
    close();
    throw error;
  }
}
