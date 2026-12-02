import { installGraphSchema, openGraphDatabase } from "./database.ts";

import { installReaderSchema } from "./reader-database.ts";

const url = process.env.NARRATA_CHOICE_GRAPH_DATABASE_URL;
if (!url) throw new Error("Set NARRATA_CHOICE_GRAPH_DATABASE_URL before installing the graph schema.");
const pool = openGraphDatabase(url);
try {
  await installGraphSchema(pool);
  if (process.env.NARRATA_READER_RELEASES_FILE) await installReaderSchema(pool);
  console.log("Choice Graph schema is ready.");
} finally {
  await pool.end();
}
