/** Host-neutral, server-side Choice Graph gateway and proof signer. */
export const CHOICE_GRAPH_PREFIX = "/choice-graph/v1/";
interface ReleaseAccess { readonly workId: string; readonly publicationId: string }

interface ReaderAccess extends ReleaseAccess {
  readonly kind: "reader";
  readonly sessionId: string;
  readonly cursor: string;
}
interface AuthorAccess extends ReleaseAccess {
  readonly kind: "author";
}
export type GraphAccess = AuthorAccess | ReaderAccess;
export type GraphRead =
  | { readonly access: AuthorAccess; readonly objectId?: string; readonly relationNode?: string }
  | { readonly access: ReaderAccess };

export function scopeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256
    && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function commitId(value: unknown): value is string {
  return typeof value === "string" && /^commit:[0-9a-f]{64}$/.test(value);
}

export function parseGraphRead(request: Request): GraphRead | undefined {
  const pathname = new URL(request.url).pathname;
  if (request.method !== "GET" || !pathname.startsWith(CHOICE_GRAPH_PREFIX)) return;
  let parts: string[];
  try {
    parts = pathname.slice(CHOICE_GRAPH_PREFIX.length).split("/").map(decodeURIComponent);
  } catch (error) {
    if (error instanceof URIError) return;
    throw error;
  }
  const [workId, publicationId, kind, objectOrSession, cursor] = parts;
  if (!scopeId(workId) || !isDigest(publicationId)) return;
  if (kind === "author") {
    const access: AuthorAccess = { kind, workId, publicationId };
    if (parts.length === 3) return { access };
    if (parts.length === 4 && isDigest(objectOrSession)) return { access, objectId: objectOrSession };
    if (parts.length === 5 && objectOrSession === "relations" && cursor && /^node:[0-9a-f]{32}$/.test(cursor)) {
      return { access, relationNode: cursor };
    }
  }
  if (kind === "reader" && parts.length === 5 && scopeId(objectOrSession) && commitId(cursor)) {
    return { access: { kind, workId, publicationId, sessionId: objectOrSession, cursor } };
  }
}


export function isDigest(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export interface ChoiceGraphGatewayOptions {
  readonly upstream: string;
  readonly signer: GraphTokenConfig;
  /** Read the native host session and authorize this exact graph, then return its account ID. */
  readonly authorize: (request: Request, access: GraphAccess) => Promise<string | undefined>;
  readonly request?: (url: URL, init: RequestInit) => Promise<Response>;
}

/** Mount on the host's origin. Only its derived proof reaches the graph service. */
export function createChoiceGraphGateway(options: ChoiceGraphGatewayOptions) {
  const upstream = new URL(options.upstream);
  const loopback = upstream.hostname === "127.0.0.1" || upstream.hostname === "localhost" || upstream.hostname === "[::1]";
  if ((upstream.protocol !== "https:" && !(loopback && upstream.protocol === "http:"))
    || upstream.username || upstream.password || upstream.pathname !== "/" || upstream.search || upstream.hash) {
    throw new TypeError("Choice Graph upstream must be a fixed HTTPS origin or local test origin");
  }
  const requestUpstream = options.request ?? fetch;
  return async (request: Request): Promise<Response | undefined> => {
    const read = parseGraphRead(request);
    if (!read) return;
    const subject = await options.authorize(request, read.access);
    if (subject === undefined) return new Response(null, { status: 401, headers: { "cache-control": "private, no-store" } });
    const destination = new URL(graphTarget(request), upstream);
    const token = await signChoiceGraphRequest(
      options.signer, new Request(destination), read.access.kind === "author" ? "read-author" : "read-reader", subject,
    );
    const response = await requestUpstream(destination, {
      method: "GET", redirect: "error", signal: request.signal,
      headers: { authorization: "Bearer " + token, "cache-control": "no-store" },
    });
    const headers = new Headers({ "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
    const type = response.headers.get("content-type");
    if (type) headers.set("content-type", type);
    return new Response(response.body, { status: response.status, headers });
  };
}

export type GraphAction = "read-author" | "read-reader" | "publish" | "record-map";
export const GRAPH_TOKEN_TYPE = "narrata-choice-graph+jwt";
export const GRAPH_TOKEN_MAXIMUM_AGE = 60;

export interface GraphTokenConfig {
  readonly issuer: string;
  readonly audience: string;
  readonly key: CryptoKey;
}

export function graphTarget(request: Request): string {
  const url = new URL(request.url);
  return url.pathname + url.search;
}

export function graphMethod(action: GraphAction): "GET" | "PUT" {
  return action === "read-author" || action === "read-reader" ? "GET" : "PUT";
}

const encode = new TextEncoder();
function base64Url(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function bodyDigest(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Sign only after the host has authorized the viewer and operation. Works in Workers and Node. */
export async function signChoiceGraphRequest(
  config: GraphTokenConfig, request: Request, action: GraphAction, subject: string, bytes?: Uint8Array,
): Promise<string> {
  const target = graphTarget(request);
  const method = graphMethod(action);
  if (!scopeId(subject) || target.length > 2048 || !target.startsWith(CHOICE_GRAPH_PREFIX)
    || request.method !== method || (method === "PUT") !== (bytes !== undefined)) {
    throw new TypeError("Invalid Choice Graph grant");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(encode.encode(JSON.stringify({ alg: "ES256", typ: GRAPH_TOKEN_TYPE })));
  const claims = base64Url(encode.encode(JSON.stringify({
    iss: config.issuer, aud: config.audience, sub: subject, iat: now, exp: now + GRAPH_TOKEN_MAXIMUM_AGE,
    method, target, action, ...(bytes === undefined ? {} : { body: await bodyDigest(bytes) }),
  })));
  const signed = header + "." + claims;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, config.key, encode.encode(signed));
  return signed + "." + base64Url(new Uint8Array(signature));
}
