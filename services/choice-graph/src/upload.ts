import { loadAuthoring, type Publication } from "@rezics/narrata/server";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { isDigest } from "@rezics/narrata/graph/gateway";
import { MAX_DESCRIPTION_BYTES } from "./publication.ts";

export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;
const MAX_EDITIONS = 16;
const MAX_OBJECTS = 32_768;
const digest = Type.String({ pattern: "^[0-9a-f]{64}$" });
const envelope = Type.Object({
  editions: Type.Array(Type.Object({
    id: digest,
    description: Type.String({ minLength: 4, maxLength: Math.ceil(MAX_DESCRIPTION_BYTES / 3) * 4 }),
    objects: Type.Array(Type.Object({
      id: digest, bytes: Type.String({ minLength: 4, maxLength: MAX_UPLOAD_BYTES }),
    }, { additionalProperties: false }), { minItems: 1, maxItems: MAX_OBJECTS }),
  }, { additionalProperties: false }), { minItems: 1, maxItems: MAX_EDITIONS }),
}, { additionalProperties: false });

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}
function decodedBase64(text: string): Uint8Array {
  const bytes = Buffer.from(text, "base64");
  if (bytes.toString("base64") !== text) throw new Error("Invalid graph upload encoding");
  return bytes;
}

/** A publisher sends one checked publication, with its checked ancestors if it declares evolution. */
export function encodeChoiceGraphUpload(publication: Publication, ancestors: readonly Publication[] = []): Uint8Array {
  const editions = [...ancestors, publication];
  if (editions.length > MAX_EDITIONS) throw new RangeError("Too many graph upload editions");
  let byteBudget = 0;
  for (const edition of editions) {
    if (edition.description.objects.length > MAX_OBJECTS) throw new RangeError("Too many publication objects");
    byteBudget += Math.ceil(edition.descriptionBytes.length / 3) * 4 + 100;
    for (const object of edition.description.objects) byteBudget += Math.ceil(object.bytes / 3) * 4 + 100;
    if (byteBudget > MAX_UPLOAD_BYTES) throw new RangeError("Choice Graph upload exceeds its byte limit");
  }
  const bytes = new TextEncoder().encode(JSON.stringify({
    editions: editions.map(edition => ({
      id: edition.publicationId, description: base64(edition.descriptionBytes),
      objects: [...edition.objects()].map(([ref, object]) => ({ id: ref.object_id, bytes: base64(object) })),
    })),
  }));
  if (bytes.length > MAX_UPLOAD_BYTES) throw new RangeError("Choice Graph upload exceeds its byte limit");
  return bytes;
}

export async function decodeChoiceGraphUpload(bytes: Uint8Array, expectedId: string): Promise<Publication> {
  if (!isDigest(expectedId) || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Invalid Choice Graph upload");
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!Value.Check(envelope, value) || value.editions.at(-1)?.id !== expectedId) throw new Error("Invalid Choice Graph upload");
  const ids = new Set<string>();
  const authoring = await loadAuthoring();
  let previous: Publication | undefined;
  try {
    for (const edition of value.editions) {
      if (ids.has(edition.id)) throw new Error("Duplicate upload edition");
      ids.add(edition.id);
      const objects = new Map(edition.objects.map(object => [object.id, object.bytes]));
      if (objects.size !== edition.objects.length) throw new Error("Duplicate upload object");
      const candidate = await authoring.readPublication(decodedBase64(edition.description), edition.id, async ref => {
        const object = objects.get(ref.object_id);
        if (!object) throw new Error("Missing upload object");
        objects.delete(ref.object_id);
        return decodedBase64(object);
      }, previous);
      previous?.free();
      previous = candidate;
      if (objects.size !== 0) throw new Error("Unreferenced upload object");
    }
    if (!previous) throw new Error("No graph publication");
    const published = previous;
    previous = undefined;
    return published;
  } finally { previous?.free(); }
}
