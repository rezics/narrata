import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isDigest } from "@rezics/narrata/graph/gateway";
import { MAX_DESCRIPTION_BYTES } from "./publication.ts";
import { GraphWriteConflict, type GraphStore, type GraphRegistration, type ReaderMapKey, type ReleaseKey } from "./store.ts";

function fileError(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

class InvalidFileSize extends Error {}

export async function readBounded(path: string, limit: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const file = await open(path, "r").catch(error => {
    if (!fileError(error, "ENOENT")) throw error;
  });
  if (!file) return undefined;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new InvalidFileSize("Invalid graph service file size");
    const bytes = new Uint8Array(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset);
      if (bytesRead === 0) throw new Error("Truncated graph service file");
      offset += bytesRead;
    }
    return bytes;
  } finally {
    await file.close();
  }
}

/** The link publishes completed bytes atomically and preserves the first concurrent writer. */
export async function putImmutable(path: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  const file = await open(temporary, "wx", 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary, path);
    } catch (error) {
      if (!fileError(error, "EEXIST")) throw error;
      const current = await readBounded(path, bytes.length).catch(error => {
        if (error instanceof InvalidFileSize) return undefined;
        throw error;
      });
      if (!current || Buffer.compare(current, bytes) !== 0) {
        throw new GraphWriteConflict("Graph version already contains different bytes");
      }
    }
  } finally {
    await unlink(temporary);
  }
}

function hashScope(...values: string[]): string {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

/** Filesystem storage for the local book demonstration and historical regression tests. */
export class ReferenceGraphStore implements GraphStore {
  readonly #root: string;

  constructor(directory: string) {
    this.#root = resolve(directory, "choice-graph-v1");
  }

  #directory(release: ReleaseKey): string {
    if (!isDigest(release.publicationId)) throw new Error("Invalid choice graph release");
    return join(this.#root, hashScope(release.workId), release.publicationId);
  }

  #mapPath(key: ReaderMapKey): string {
    if (!/^commit:[0-9a-f]{64}$/.test(key.cursor)) throw new Error("Invalid reader map scope");
    return join(this.#directory(key), "readers", hashScope(key.accountId, key.sessionId), key.cursor.slice(7) + ".json");
  }

  async register({ release, description, objects }: GraphRegistration): Promise<void> {
    const directory = this.#directory(release);
    for (const [id, bytes] of objects) {
      await putImmutable(join(directory, "objects", id + ".cbor"), bytes);
    }
    await putImmutable(join(directory, "publication.json"), description);
  }

  description(release: ReleaseKey) {
    return readBounded(join(this.#directory(release), "publication.json"), MAX_DESCRIPTION_BYTES);
  }

  object(release: ReleaseKey, objectId: string, maximum: number) {
    if (!isDigest(objectId)) throw new Error("Invalid choice graph object identity");
    return readBounded(join(this.#directory(release), "objects", objectId + ".cbor"), maximum);
  }

  recordMap(key: ReaderMapKey, bytes: Uint8Array) {
    return putImmutable(this.#mapPath(key), bytes);
  }

  map(key: ReaderMapKey, maximum: number) {
    return readBounded(this.#mapPath(key), maximum);
  }
}
