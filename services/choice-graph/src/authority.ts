import { createHash } from "node:crypto";
import { jwtVerify } from "jose";
import { Type } from "typebox";
import { Value } from "typebox/value";
import {
  GRAPH_TOKEN_MAXIMUM_AGE, GRAPH_TOKEN_TYPE, graphMethod, graphTarget, scopeId, type GraphAction, type GraphTokenConfig,
} from "@rezics/narrata/graph/gateway";
export { signChoiceGraphRequest, type GraphAction, type GraphTokenConfig } from "@rezics/narrata/graph/gateway";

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

export function digestBody(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function choiceGraphVerifier(config: GraphTokenConfig) {
  return async (request: Request, action: GraphAction): Promise<GraphIdentity | undefined> => {
    const authorization = request.headers.get("authorization");
    if (!authorization || authorization.length > 4096 || !/^Bearer [A-Za-z0-9_.-]+$/.test(authorization)) return;
    try {
      const { payload, protectedHeader } = await jwtVerify(authorization.slice(7), config.key, {
        algorithms: ["ES256"], issuer: config.issuer, audience: config.audience,
        maxTokenAge: GRAPH_TOKEN_MAXIMUM_AGE, clockTolerance: 5, requiredClaims: ["iat", "exp", "sub"],
      });
      if (protectedHeader.typ !== GRAPH_TOKEN_TYPE || !Value.Check(claimsSchema, payload)
        || !scopeId(payload.sub) || payload.action !== action || payload.method !== graphMethod(action)
        || payload.method !== request.method || payload.target !== graphTarget(request)
        || payload.exp <= payload.iat || payload.exp - payload.iat > GRAPH_TOKEN_MAXIMUM_AGE
        || (payload.method === "PUT") !== (payload.body !== undefined)) return;
      return { subject: payload.sub, ...(payload.body === undefined ? {} : { bodyDigest: payload.body }) };
    } catch {
      return;
    }
  };
}
