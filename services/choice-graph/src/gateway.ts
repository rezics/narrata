import { signChoiceGraphRequest, type GraphTokenConfig } from "./authority.ts";
import { parseGraphRead, type GraphAccess } from "./index.ts";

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
    const incoming = new URL(request.url);
    const destination = new URL(incoming.pathname + incoming.search, upstream);
    const token = await signChoiceGraphRequest(
      options.signer, new Request(destination), read.access.kind === "author" ? "read-author" : "read-reader", subject,
    );
    return requestUpstream(destination, {
      method: "GET", redirect: "error", signal: request.signal,
      headers: { authorization: "Bearer " + token, "cache-control": "no-store" },
    });
  };
}
