import { readFile } from "node:fs/promises";
import { Pool, type PoolClient } from "pg";
import { referenceRelationsSql } from "@rezics/narrata/server";

export function openGraphDatabase(connectionString: string): Pool {
  return new Pool({
    connectionString, max: 12, connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000, statement_timeout: 15_000,
    application_name: "narrata-choice-graph",
  });
}

export async function transaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
  mode: "READ COMMITTED READ WRITE" | "REPEATABLE READ READ ONLY" = "READ COMMITTED READ WRITE",
  schema: "choice_graph" | "narrata_reader" = "choice_graph",
): Promise<T> {
  const client = await pool.connect();
  let unusable = true;
  try {
    await client.query("BEGIN ISOLATION LEVEL " + mode);
    unusable = false;
    try {
      await client.query("SET LOCAL search_path TO " + schema + ", pg_catalog");
      const result = await run(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { unusable = true; }
      throw error;
    }
  } finally {
    client.release(unusable);
  }
}

export async function installGraphSchema(pool: Pool): Promise<void> {
  const [schema, relations, indexes] = await Promise.all([
    readFile(new URL("../db/schema.sql", import.meta.url), "utf8"),
    readFile(referenceRelationsSql, "utf8"),
    readFile(new URL("../db/indexes.sql", import.meta.url), "utf8"),
  ]);
  await transaction(pool, async client => {
    await client.query("SELECT pg_catalog.pg_advisory_xact_lock(184458541, 1)");
    await client.query("CREATE SCHEMA IF NOT EXISTS choice_graph");
    await client.query(`CREATE TABLE IF NOT EXISTS choice_graph.schema_baseline (
      name text PRIMARY KEY CHECK (name = 'initial')
    )`);
    const baseline = await client.query("SELECT name FROM choice_graph.schema_baseline WHERE name = 'initial'");
    if (baseline.rowCount === 0) {
      await client.query(schema);
      await client.query(relations);
      await client.query("INSERT INTO choice_graph.schema_baseline (name) VALUES ('initial')");
    }
    await client.query(indexes);
  });
}

export async function graphDatabaseReady(pool: Pool): Promise<boolean> {
  const { rows } = await pool.query(`SELECT EXISTS (
    SELECT 1 FROM choice_graph.schema_baseline WHERE name = 'initial'
  ) AND to_regclass('choice_graph.publications') IS NOT NULL
    AND to_regclass('choice_graph.objects') IS NOT NULL
    AND to_regclass('choice_graph.reader_maps') IS NOT NULL
    AND to_regclass('choice_graph.narrative_edge') IS NOT NULL AS ready`);
  return rows[0]?.ready === true;
}
