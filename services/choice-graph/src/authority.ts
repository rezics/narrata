import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { CHOICE_GRAPH_PREFIX, scopeId } from "./index.ts";

export type GraphAction = "read-author" | "read-reader" | "publish" | "record-map";

const tokenType = "narrata-choice-graph+jwt";
const maximumAge = 60;
const textDigest = "^[0-9a-f]{64}$";
const claimsSchema = Type.Object({
  sub: Type.String({ minLength: 1, maxLength: 256 }),
  iat: Type.Integer(),
  exp: Type.Integer(),
  method: Type.Union([Type.Literal("GET"), Type.Literal("PUT")]),
  target: Type.String({ maxLength: 2048 }),
  action: Type.Union([
    Type.Literal("read-author"), Type.Literal("read-reader"), Type.Literal("publish"), Type.Literal("record-map"),
  ]),
  body: Type.Optional(Type.String({ pattern: textDigest })),
});

export interface GraphIdentity {
  readonly subject: string;
  readonly bodyDigest?: string;
}

export interface GraphTokenConfig {
  readonly issuer: string;
  readonly audience: string;
  readonly key: CryptoKey;
}

function target(request: Request): string {
  const url = new URL(request.url);
  return url.pathname + url.search;
}
function method(action: GraphAction): "GET" | "PUT" {
  return action === "read-author" || action === "read-reader" ? "GET" : "PUT";
}
export function digestBody(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Called by the host backend after it has authorized this viewer and this operation. */
export async function signChoiceGraphRequest(
  config: GraphTokenConfig, request: Request, action: GraphAction, subject: string, bytes?: Uint8Array,
): Promise<string> {
  const path = target(request);
  const required = method(action);
  if (!scopeId(subject) || path.length > 2048 || !path.startsWith(CHOICE_GRAPH_PREFIX)
    || request.method !== required || (required === "PUT") !== (bytes !== undefined)) {
    throw new TypeError("Invalid Choice Graph grant");
  }
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ method: required, target: path, action, ...(bytes ? { body: digestBody(bytes) } : {}) })
    .setProtectedHeader({ alg: "ES256", typ: tokenType })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setSubject(subject)
    .setIssuedAt(now)
    .setExpirationTime(now + maximumAge)
    .sign(config.key);
}

export function choiceGraphVerifier(config: GraphTokenConfig) {
  return async (request: Request, action: GraphAction): Promise<GraphIdentity | undefined> => {
    const authorization = request.headers.get("authorization");
    if (!authorization || authorization.length > 4096 || !/^Bearer [A-Za-z0-9_.-]+$/.test(authorization)) return;
    try {
      const { payload, protectedHeader } = await jwtVerify(authorization.slice(7), config.key, {
        algorithms: ["ES256"], issuer: config.issuer, audience: config.audience,
        maxTokenAge: maximumAge, clockTolerance: 5, requiredClaims: ["iat", "exp", "sub"],
      });
      if (protectedHeader.typ !== tokenType || !Value.Check(claimsSchema, payload)
        || !scopeId(payload.sub) || payload.action !== action || payload.method !== method(action)
        || payload.method !== request.method || payload.target !== target(request)
        || payload.exp <= payload.iat || payload.exp - payload.iat > maximumAge
        || (payload.method === "PUT") !== (payload.body !== undefined)) return;
      return { subject: payload.sub, ...(payload.body === undefined ? {} : { bodyDigest: payload.body }) };
    } catch {
      return;
    }
  };
}
