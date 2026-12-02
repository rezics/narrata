import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { PostgresStore, referenceLibrariesSql, type TransactionalSql } from "@rezics/narrata/server";
import { transaction } from "./database.ts";
import type { HostedReaderLibrary } from "./hosted-reader.ts";

const quota = { bytes: 32 * 1024 * 1024, objects: 4096, keys: 4096 };

export async function installReaderSchema(pool: Pool): Promise<void> {
  const sql = await readFile(referenceLibrariesSql, "utf8");
  await transaction(pool, async client => {
    await client.query("SELECT pg_catalog.pg_advisory_xact_lock(184458541, 2)");
    await client.query("CREATE SCHEMA IF NOT EXISTS narrata_reader");
    const result = await client.query("SELECT to_regclass('narrata_reader.narrata_libraries') AS libraries");
    if (result.rows[0]?.libraries === null) await client.query(sql);
  }, "READ COMMITTED READ WRITE", "narrata_reader");
}

export async function readerDatabaseReady(pool: Pool): Promise<boolean> {
  const { rows } = await pool.query(`SELECT
    to_regclass('narrata_reader.narrata_libraries') IS NOT NULL
    AND to_regclass('narrata_reader.narrata_objects') IS NOT NULL
    AND to_regclass('narrata_reader.narrata_keys') IS NOT NULL AS ready`);
  return rows[0]?.ready === true;
}

export function readerLibrary(pool: Pool) {
  const sql: TransactionalSql = {
    transaction: (mode, run) => transaction(pool, async client =>
      run({ query: (query, params = []) => client.query<Record<string, unknown>>(query, [...params]) }),
    mode, "narrata_reader"),
  };
  return async function open(accountId: string, workId: string): Promise<HostedReaderLibrary> {
    const id = await transaction(pool, async client => {
      const scope = [accountId, workId];
      const inserted = await client.query(`INSERT INTO narrata_libraries (owner_key, work_key, id)
        VALUES ($1, $2, $3) ON CONFLICT (owner_key, work_key) WHERE active DO NOTHING RETURNING id`,
      [...scope, randomBytes(16)]);
      const row = inserted.rows[0] ?? (await client.query(
        "SELECT id FROM narrata_libraries WHERE owner_key = $1 AND work_key = $2 AND active", scope,
      )).rows[0];
      if (!(row?.id instanceof Uint8Array) || row.id.length !== 16) throw new Error("Reader library is unavailable");
      return Uint8Array.from(row.id);
    }, "READ COMMITTED READ WRITE", "narrata_reader");
    return { id, store: new PostgresStore(sql, id, quota) };
  };
}
