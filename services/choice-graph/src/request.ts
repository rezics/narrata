export class RequestError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export async function readBody(request: Request, maximum: number, mediaType: string): Promise<Uint8Array> {
  const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim();
  if (type !== mediaType) throw new RequestError(415, mediaType === "application/json" ? "json_required" : "cbor_required");
  const length = request.headers.get("content-length");
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > maximum)) {
    throw new RequestError(413, "body_too_large");
  }
  if (!request.body) throw new RequestError(400, "body_required");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > maximum) {
        await reader.cancel();
        throw new RequestError(413, "body_too_large");
      }
      chunks.push(item.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}
