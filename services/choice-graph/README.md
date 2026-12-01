# Choice Graph service

This deployable Bun and Elysia service stores author graphs, relation projections, and confirmed reader maps in PostgreSQL. The book host keeps its existing account sessions and renders the returned graph views.

## Configure and run

Build from the repository root with `task choice-graph:build`. Configure the following environment variables for the service.

| Setting | Value |
| --- | --- |
| `NARRATA_CHOICE_GRAPH_DATABASE_URL` | Connection string for the Narrata-owned PostgreSQL database |
| `NARRATA_CHOICE_GRAPH_ISSUER` | Exact identity of the trusted host gateway |
| `NARRATA_CHOICE_GRAPH_PUBLIC_KEY_FILE` | ES256 public key in PEM SPKI format |
| `NARRATA_CHOICE_GRAPH_AUDIENCE` | Token audience, defaults to `narrata-choice-graph` |
| `NARRATA_CHOICE_GRAPH_HOST`, `NARRATA_CHOICE_GRAPH_PORT` | Listener, defaults to `127.0.0.1:8080` |

Run `task choice-graph:migrate` with a migration role, then `task choice-graph:start` with the service role. The service role needs schema usage and read/insert access to its tables. `/health/live` reports process liveness and `/health/ready` checks database readiness.

`task choice-graph:image` builds the container. Run the same image with `src/migrate.ts` as its command to install the baseline. Mount the public key read-only and inject the database URL through the deployment's secret settings. Provide TLS through the ingress.

## Host integration

Mount [createChoiceGraphGateway](src/gateway.ts) from `@narrata/choice-graph/gateway` on the book host's origin. Its authorization callback resolves the existing host session and checks the exact requested book, release and reader execution. The gateway sends an ES256 proof to Narrata. The private key stays with the host gateway.

Publishers can use [encodeChoiceGraphUpload](src/upload.ts) and [signChoiceGraphRequest](src/authority.ts) through `@narrata/choice-graph/publisher`. Readers use the same graph and map formats as the reference SDK. See the [HTTP contract and sign-in flow](../../docs/choice-graph.md).

## Check

Set `NARRATA_CHOICE_GRAPH_TEST_DATABASE_URL` to a test PostgreSQL role with `CREATEDB`, then run `task check:choice-graph`. The test uses a disposable database and restarts the standalone service. Use `task choice-graph:unit` for the types, grants and local file reference tests.

To regenerate query bindings, install the schema on a development database, set `DATABASE_URL` to that database and run `task choice-graph:generate`. The generated bindings ship with the service.
