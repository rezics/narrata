import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PostgresStore, type TransactionalSql } from "@rezics/narrata/server";

const quota = { bytes: 32 * 1024 * 1024, objects: 4096, keys: 4096 };

/** Local PostgreSQL-compatible reference database. A live host supplies its own SQL port. */
export async function openHostedBookStorage(directory: string) {
  const sql = await readFile(new URL("../../../packages/narrata/kernel/js/server/001-libraries.sql", import.meta.url), "utf8");
  const db = await PGlite.create(directory);
  try {
    await db.exec(sql);
  } catch (error) {
    await db.close();
    throw error;
  }
  const database: TransactionalSql = {
    transaction(mode, run) {
      return db.transaction(async tx => {
        await tx.query("SET TRANSACTION ISOLATION LEVEL " + mode);
        return run({
          query: (text, params = []) => tx.query<Record<string, unknown>>(text, [...params]),
        });
      });
    },
  };
  return {
    async create(account: string, work: string) {
      const id = Uint8Array.from(randomBytes(16));
      await db.query("INSERT INTO narrata_libraries (id, owner_key, work_key) VALUES ($1, $2, $3)", [id, account, work]);
      return { id, store: new PostgresStore(database, id, quota) };
    },
    close: () => db.close(),
  };
}
