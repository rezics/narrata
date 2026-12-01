import { createHash } from "node:crypto";
import type { Publication } from "@rezics/narrata/server";

export const MAX_DESCRIPTION_BYTES = 4 * 1024 * 1024;
export const MAX_GRAPH_BYTES = 512 * 1024 * 1024;
const ENVELOPE_BYTES = 56;
const descriptionDomain = Buffer.from("narrata.nodes.publication");
const envelopeMagic = Buffer.from("NARRATA\0");

type GraphFiles = Publication["description"]["graph"];
interface GraphObject {
  readonly id: string;
  readonly bytes: number;
  readonly role: "graph_index" | "graph_tile" | "labels";
}
export interface StoredPublication {
  readonly graph: GraphFiles;
  readonly objects: ReadonlyMap<string, GraphObject>;
}

export function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidPublication(): never {
  throw new Error("Invalid choice graph publication");
}

/** Match the domain-separated publication identity before reading the graph-facing fields. */
export function readPublication(bytes: Uint8Array, publicationId: string): StoredPublication {
  if (bytes.length > MAX_DESCRIPTION_BYTES) invalidPublication();
  const widths = Buffer.alloc(12);
  widths.writeUInt16BE(descriptionDomain.length, 0);
  widths.writeUInt16BE(1, 2);
  widths.writeBigUInt64BE(BigInt(bytes.length), 4);
  const actualId = createHash("sha256").update("NARRATA-DIGEST\0")
    .update(widths.subarray(0, 2)).update(descriptionDomain).update(widths.subarray(2)).update(bytes).digest("hex");
  if (actualId !== publicationId) invalidPublication();
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!record(value) || value.format_version !== 1 || !record(value.graph) || !Array.isArray(value.objects)) invalidPublication();
  const { artifact_id, format_version, index_object_id, labels } = value.graph;
  if (typeof artifact_id !== "string" || !/^artifact:[0-9a-f]{64}$/.test(artifact_id) || artifact_id !== value.artifact_id
    || format_version !== 1 || !isDigest(index_object_id) || !Array.isArray(labels)) invalidPublication();
  const references: readonly unknown[] = value.objects;
  const objects = new Map<string, GraphObject>();
  for (const ref of references) {
    if (!record(ref)) invalidPublication();
    const { role, object_id, encoding, bytes } = ref;
    if (role !== "graph_index" && role !== "graph_tile" && role !== "labels") continue;
    if (!isDigest(object_id) || encoding !== "cbor" || typeof bytes !== "number" || !Number.isSafeInteger(bytes)
      || bytes < ENVELOPE_BYTES || bytes > MAX_GRAPH_BYTES || objects.has(object_id)) invalidPublication();
    objects.set(object_id, { id: object_id, bytes, role });
  }
  const rawLabels: readonly unknown[] = labels;
  const graphLabels = rawLabels.map(label => {
    if (!record(label) || typeof label.cluster !== "string" || !/^cluster:[0-9a-f]{32}$/.test(label.cluster)
      || !isDigest(label.object_id) || objects.get(label.object_id)?.role !== "labels") invalidPublication();
    return { cluster: label.cluster, object_id: label.object_id };
  });
  if (objects.get(index_object_id)?.role !== "graph_index") invalidPublication();
  return { graph: { artifact_id, format_version, index_object_id, labels: graphLabels }, objects };
}

export function checkGraphObject(bytes: Uint8Array, reference: GraphObject): void {
  if (bytes.length !== reference.bytes || Buffer.compare(bytes.subarray(0, 8), envelopeMagic) !== 0) invalidPublication();
  const header = new DataView(bytes.buffer, bytes.byteOffset, ENVELOPE_BYTES);
  const kind = header.getUint16(10);
  const expectedKind = reference.role === "graph_index" ? kind === 0x0120
    : reference.role === "labels" ? kind === 0x0124 : kind >= 0x0121 && kind <= 0x0123;
  if (!expectedKind || header.getUint16(8) !== 0 || header.getUint16(12) !== 1 || header.getUint16(14) !== 0
    || header.getBigUint64(16) !== BigInt(bytes.length - ENVELOPE_BYTES)) invalidPublication();
  const payload = bytes.subarray(ENVELOPE_BYTES);
  if (Buffer.compare(createHash("sha256").update(payload).digest(), bytes.subarray(24, 56)) !== 0
    || createHash("sha256").update("narrata-object\0").update(bytes.subarray(10, 14)).update(payload).digest("hex") !== reference.id) invalidPublication();
}
