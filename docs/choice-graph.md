# Choice Graph service

Narrata owns author graphs, relation queries, and each reader's revealed route. The book host owns book content, translations, the table of contents, and its account session. Story execution and game saves stay with their engine.

## Runtime and database

[The service](../services/choice-graph/README.md) runs on Bun and Elysia 2, with TypeBox at the HTTP boundary and node-postgres for PostgreSQL. It pins the REZICS Elysia release candidate and TypeScript 7.1 beta. Reylo generates checked query bindings against the service schema. Deployment uses the generated bindings and parameterized SQL. [REZICS Kernel dependencies](https://github.com/rezics/rezics-next/blob/9f53639b11a88354655cebe7bec8e20e74fba14c/services/kernel/package.json) · [Reylo code generation](https://reylo.dev/docs/typescript/#codegen)

Publication registers the description, checked graph objects, and relation rows in one transaction. Identical retries preserve the first bytes. Reader maps are immutable snapshots tied to a work, publication, account, execution, and confirmed cursor. PostgreSQL holds the graph and reader map data needed to restart the service. Reading stored graph data does not replay a save.

The Hosted Book demo uses the filesystem reference adapter. The standalone entry point uses PostgreSQL.

## Account flow

For an embedded reader, mount the [gateway](../services/choice-graph/src/gateway.ts) on the host origin. The browser sends its existing REZICS session cookie to REZICS. REZICS checks that account's access to the requested work, publication, and execution. It then sends a short-lived ES256 proof to Narrata for that exact HTTP request. The graph origin receives a scoped identity and operation. The REZICS cookie remains on its own origin.

The proof binds issuer, audience, account, method, target, and operation. A write also covers the body digest. The gateway derives access from the actual host session for each request. A visitor without a session uses the normal REZICS sign-in flow. The embedded page does not need a second login prompt or browser token store.

A future standalone site can use REZICS as an OpenID Connect identity provider. Register a first-party client and use Authorization Code with PKCE. An existing IdP session can satisfy a silent `prompt=none` request when no interaction or new consent is required. Handle `login_required` and `consent_required` by starting the ordinary top-level flow. [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html#AuthRequest) · [REZICS website provider](https://github.com/rezics/rezics-next/blob/9f53639b11a88354655cebe7bec8e20e74fba14c/services/auth/src/website-provider.ts)

## HTTP contract

Each route in the table is under `/choice-graph/v1/:workId/:publicationId`. Encode individual path segments. Requests carry the gateway-issued bearer proof. Responses containing graph data use private, no-store caching.

| Request | Grant | Data |
| --- | --- | --- |
| `GET /author` | `read-author` | Published graph metadata |
| `GET /author/:objectId` | `read-author` | An object from that publication's author graph |
| `GET /author/relations/:nodeId?after=&limit=` | `read-author` | Outgoing relation rows, with a decimal continuation cursor |
| `GET /reader/:sessionId/:cursor` | `read-reader` | The authenticated account's confirmed reader map |
| `PUT /publication` | `publish` | Checked release upload encoded by `encodeChoiceGraphUpload` |
| `PUT /reader/:sessionId/:cursor` | `record-map` | A reader map derived by the trusted publisher from confirmed progress |

The publication upload includes the current checked release and necessary evolution ancestors in oldest-first order. The graph service retains graph objects and relation data after validation. Upload size is limited to 64 MiB. Reader maps have an 8 MiB limit. Relation pages are limited to 256 rows. Use the existing single-cursor reader map decoder when rendering.

Match the service configuration and migration commands in the [service README](../services/choice-graph/README.md). The public service uses one PostgreSQL backend and one HTTP contract.

## Launch acceptance

The service check starts a standalone process against fresh PostgreSQL tables, registers a checked publication, stores a confirmed map, and restarts the process in an empty working directory. An existing host session reads the same map without a redirect or a new cookie. A different account is denied, and an authorized author can read the full graph. A rejected publication leaves existing graph access intact.

The host gateway is ready to mount. The live REZICS deployment still requires its own session and work authorization callback, signing key, and upstream configuration.
