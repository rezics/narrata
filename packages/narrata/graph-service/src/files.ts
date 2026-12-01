import { randomUUID } from "node:crypto";
import { link, mkdir, open, unlink } from "node:fs/promises";
import { dirname } from "node:path";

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

export class GraphWriteConflict extends Error {
  override name = "GraphWriteConflict";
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
