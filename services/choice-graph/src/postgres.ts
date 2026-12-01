import { PostgresRelations, type SqlTransaction } from "@rezics/narrata/server";
import type { Pool, PoolClient } from "pg";
import { transaction } from "./database.ts";
import { graphEdges, object as readObject, publication as readPublication, readerMap } from "./queries.ts";
import {
  GraphWriteConflict, type GraphRegistration, type GraphStore, type ReaderMapKey, type ReleaseKey,
} from "./store.ts";

function releaseParams(key: ReleaseKey) {
  return { work_id: key.workId, publication_id: key.publicationId };
}

function copyBytes(bytes: unknown): Uint8Array<ArrayBuffer> | undefined {
  if (bytes === undefined) return undefined;
  if (!(bytes instanceof Uint8Array)) throw new Error("PostgreSQL did not return graph bytes as bytea");
  return Uint8Array.from(bytes);
}

function relationsTransaction(client: PoolClient): SqlTransaction {
  return {
    async query(text, parameters = []) {
      const values = parameters.map(value => value instanceof Uint8Array ? Buffer.from(value) : value);
      return client.query<Record<string, unknown>>(text, values);
    },
  };
}

/** The service owns these tables and only inserts immutable records. */
export class PostgresGraphStore implements GraphStore {
  constructor(private readonly pool: Pool) {}

  async register({ release, description, objects, publication }: GraphRegistration): Promise<void> {
    await transaction(this.pool, async client => {
      const parameters = [release.workId, release.publicationId, Buffer.from(description)];
      const inserted = await client.query(`INSERT INTO choice_graph.publications
        (work_id, publication_id, description, artifact_id) VALUES ($1, $2, $3, $4)
        ON CONFLICT DO NOTHING`, [...parameters, publication.artifactId]);
      if (inserted.rowCount === 0) {
        const existing = await client.query(`SELECT description = $3::bytea AS matches
          FROM choice_graph.publications WHERE work_id = $1 AND publication_id = $2`, parameters);
        if (existing.rows[0]?.matches !== true) throw new GraphWriteConflict("Conflicting graph publication");
        return;
      }
      for (const [id, bytes] of objects) {
        await client.query(`INSERT INTO choice_graph.objects
          (work_id, publication_id, object_id, bytes) VALUES ($1, $2, $3, $4)`,
        [release.workId, release.publicationId, id, Buffer.from(bytes)]);
      }
      // The existing checked projection writer shares the transaction that makes the release visible.
      await new PostgresRelations({
        transaction: (_mode, run) => run(relationsTransaction(client)),
      }).load(publication);
    });
  }

  async description(release: ReleaseKey) {
    const row = await readPublication.run(this.pool, releaseParams(release));
    return copyBytes(row?.description);
  }

  async object(release: ReleaseKey, objectId: string, maximum: number) {
    const row = await readObject.run(this.pool, { ...releaseParams(release), object_id: objectId, maximum });
    return copyBytes(row?.bytes);
  }

  async recordMap(key: ReaderMapKey, bytes: Uint8Array): Promise<void> {
    await transaction(this.pool, async client => {
      const parameters = [key.workId, key.publicationId, key.accountId, key.sessionId, key.cursor, Buffer.from(bytes)];
      const inserted = await client.query(`INSERT INTO choice_graph.reader_maps
        (work_id, publication_id, account_id, session_id, cursor, bytes) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT DO NOTHING`, parameters);
      if (inserted.rowCount === 0) {
        const existing = await client.query(`SELECT bytes = $6::bytea AS matches FROM choice_graph.reader_maps
          WHERE work_id = $1 AND publication_id = $2 AND account_id = $3 AND session_id = $4 AND cursor = $5`, parameters);
        if (existing.rows[0]?.matches !== true) throw new GraphWriteConflict("Conflicting confirmed reader map");
      }
    });
  }

  async map(key: ReaderMapKey, maximum: number) {
    const row = await readerMap.run(this.pool, {
      ...releaseParams(key), account_id: key.accountId, session_id: key.sessionId, cursor: key.cursor, maximum,
    });
    return copyBytes(row?.bytes);
  }

  async edges(release: ReleaseKey, sourceId: string, afterEdge: string, limit: number) {
    return graphEdges.run(this.pool, {
      ...releaseParams(release), source_id: sourceId, after_edge: afterEdge, page_size: limit,
    });
  }
}
