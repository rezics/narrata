import type { Publication } from "@rezics/narrata/server";

export interface ReleaseKey {
  readonly workId: string;
  readonly publicationId: string;
}

export interface ReaderMapKey extends ReleaseKey {
  readonly accountId: string;
  readonly sessionId: string;
  readonly cursor: string;
}

export interface GraphRegistration {
  readonly release: ReleaseKey;
  readonly description: Uint8Array;
  readonly objects: ReadonlyMap<string, Uint8Array>;
  readonly publication: Publication;
}

export interface GraphStore {
  register(input: GraphRegistration): Promise<void>;
  description(release: ReleaseKey): Promise<Uint8Array<ArrayBuffer> | undefined>;
  object(release: ReleaseKey, objectId: string, maximum: number): Promise<Uint8Array<ArrayBuffer> | undefined>;
  recordMap(key: ReaderMapKey, bytes: Uint8Array): Promise<void>;
  map(key: ReaderMapKey, maximum: number): Promise<Uint8Array<ArrayBuffer> | undefined>;
}

export class GraphWriteConflict extends Error {
  override name = "GraphWriteConflict";
}
