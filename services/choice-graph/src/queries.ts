// Written by `reylo generate typescript` from ../db/queries/*.sql: edit the queries and run it again, never this file.
import * as reylo from "reylo";
import type { Query } from "reylo";

/**
 * ```sql
 * SELECT
 *   e.edge_no::text AS edge_number,
 *   'node:' || encode(e.source_node, 'hex') AS source,
 *   'node:' || encode(e.target_node, 'hex') AS target,
 *   e.kind::integer AS kind
 * FROM choice_graph.publications AS p
 * JOIN choice_graph.narrative_edge AS e
 *   ON e.artifact = decode(substring(p.artifact_id FROM 10), 'hex') AND e.version = 1
 * WHERE p.work_id = :work_id::text AND p.publication_id = :publication_id::text
 *   AND e.source_node = decode(:source_id::text, 'hex')
 *   AND e.edge_no > :after_edge::bigint
 * ORDER BY e.edge_no
 * LIMIT :page_size::integer;
 * ```
 */
export const graphEdges = reylo.definePostgresQuery({
  sql: "SELECT\n  e.edge_no::text AS edge_number,\n  'node:' || encode(e.source_node, 'hex') AS source,\n  'node:' || encode(e.target_node, 'hex') AS target,\n  e.kind::integer AS kind\nFROM choice_graph.publications AS p\nJOIN choice_graph.narrative_edge AS e\n  ON e.artifact = decode(substring(p.artifact_id FROM 10), 'hex') AND e.version = 1\nWHERE p.work_id = :work_id::text AND p.publication_id = :publication_id::text\n  AND e.source_node = decode(:source_id::text, 'hex')\n  AND e.edge_no > :after_edge::bigint\nORDER BY e.edge_no\nLIMIT :page_size::integer;\n",
  params: ["work_id","publication_id","source_id","after_edge","page_size"],
  cardinality: "many",
  readOnly: true,
  text: "SELECT\n  e.edge_no::text AS edge_number,\n  'node:' || encode(e.source_node, 'hex') AS source,\n  'node:' || encode(e.target_node, 'hex') AS target,\n  e.kind::integer AS kind\nFROM choice_graph.publications AS p\nJOIN choice_graph.narrative_edge AS e\n  ON e.artifact = decode(substring(p.artifact_id FROM 10), 'hex') AND e.version = 1\nWHERE p.work_id = $1::text AND p.publication_id = $2::text\n  AND e.source_node = decode($3::text, 'hex')\n  AND e.edge_no > $4::bigint\nORDER BY e.edge_no\nLIMIT $5::integer;",
  order: ["work_id","publication_id","source_id","after_edge","page_size"],
  marks: [[349,351],[381,383],[419,421],[454,456],[490,492]],
  inputs: {"work_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"publication_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"source_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"after_edge":{"type":{"kind":"integer","bits":64,"label":"int8"},"nullable":false},"page_size":{"type":{"kind":"integer","bits":32,"label":"int4"},"nullable":false}},
  columns: [["edge_number","text"],["source","text"],["target","text"],["kind","int"]],
  row: (v) => ({ "edge_number": v[0], "source": v[1], "target": v[2], "kind": v[3] }),
  source: "db/queries/graph-edges.sql",
  sqlcommenter: true,
  jsonSchema: {"input":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"work_id":{"type":"string"},"publication_id":{"type":"string"},"source_id":{"type":"string"},"after_edge":{"type":["integer","string"],"format":"int64"},"page_size":{"type":"integer","format":"int32"}},"required":["work_id","publication_id","source_id","after_edge","page_size"],"additionalProperties":false},"output":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"array","items":{"type":"object","properties":{"edge_number":{"type":"string"},"source":{"type":"string"},"target":{"type":"string"},"kind":{"type":"integer","format":"int32"}},"required":["edge_number","source","target","kind"]}}},
}) as Query<{ work_id: string; publication_id: string; source_id: string; after_edge: number | bigint | string; page_size: number }, { edge_number: string; source: string; target: string; kind: number }, "many", "postgres", import("reylo").PostgresQueryError<{}>> & {
  readonly source: string;
  readonly "~standard": { readonly query: { readonly columns: readonly [{ readonly name: "edge_number"; decode(value: string): string }, { readonly name: "source"; decode(value: string): string }, { readonly name: "target"; decode(value: string): string }, { readonly name: "kind"; decode(value: string): number }] } };
};
export declare namespace graphEdges {
  type Params = { work_id: string; publication_id: string; source_id: string; after_edge: number | bigint | string; page_size: number };
  type Row = { edge_number: string; source: string; target: string; kind: number };
  type QueryError = import("reylo").PostgresQueryError<{}>;
}

/**
 * ```sql
 * SELECT bytes
 * FROM choice_graph.objects
 * WHERE work_id = :work_id::text AND publication_id = :publication_id::text
 *   AND object_id = :object_id::text AND octet_length(bytes) <= :maximum::integer;
 * ```
 */
export const object = reylo.definePostgresQuery({
  sql: "SELECT bytes\nFROM choice_graph.objects\nWHERE work_id = :work_id::text AND publication_id = :publication_id::text\n  AND object_id = :object_id::text AND octet_length(bytes) <= :maximum::integer;\n",
  params: ["work_id","publication_id","object_id","maximum"],
  cardinality: "maybeOne",
  readOnly: true,
  text: "SELECT bytes\nFROM choice_graph.objects\nWHERE work_id = $1::text AND publication_id = $2::text\n  AND object_id = $3::text AND octet_length(bytes) <= $4::integer;",
  order: ["work_id","publication_id","object_id","maximum"],
  marks: [[55,57],[85,87],[112,114],[148,150]],
  inputs: {"work_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"publication_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"object_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"maximum":{"type":{"kind":"integer","bits":32,"label":"int4"},"nullable":false}},
  columns: [["bytes","bytes"]],
  row: (v) => ({ "bytes": v[0] }),
  source: "db/queries/object.sql",
  sqlcommenter: true,
  jsonSchema: {"input":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"work_id":{"type":"string"},"publication_id":{"type":"string"},"object_id":{"type":"string"},"maximum":{"type":"integer","format":"int32"}},"required":["work_id","publication_id","object_id","maximum"],"additionalProperties":false},"output":{"$schema":"https://json-schema.org/draft/2020-12/schema","anyOf":[{"type":"object","properties":{"bytes":{"type":"string","format":"byte","contentEncoding":"base64"}},"required":["bytes"]},{"type":"null"}]}},
}) as Query<{ work_id: string; publication_id: string; object_id: string; maximum: number }, { bytes: Uint8Array }, "maybeOne", "postgres", import("reylo").PostgresQueryError<{}>> & {
  readonly source: string;
  readonly "~standard": { readonly query: { readonly columns: readonly [{ readonly name: "bytes"; decode(value: string): Uint8Array }] } };
};
export declare namespace object {
  type Params = { work_id: string; publication_id: string; object_id: string; maximum: number };
  type Row = { bytes: Uint8Array };
  type QueryError = import("reylo").PostgresQueryError<{}>;
}

/**
 * ```sql
 * SELECT description
 * FROM choice_graph.publications
 * WHERE work_id = :work_id::text AND publication_id = :publication_id::text;
 * ```
 */
export const publication = reylo.definePostgresQuery({
  sql: "SELECT description\nFROM choice_graph.publications\nWHERE work_id = :work_id::text AND publication_id = :publication_id::text;\n",
  params: ["work_id","publication_id"],
  cardinality: "maybeOne",
  readOnly: true,
  text: "SELECT description\nFROM choice_graph.publications\nWHERE work_id = $1::text AND publication_id = $2::text;",
  order: ["work_id","publication_id"],
  marks: [[66,68],[96,98]],
  inputs: {"work_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"publication_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false}},
  columns: [["description","bytes"]],
  row: (v) => ({ "description": v[0] }),
  source: "db/queries/publication.sql",
  sqlcommenter: true,
  jsonSchema: {"input":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"work_id":{"type":"string"},"publication_id":{"type":"string"}},"required":["work_id","publication_id"],"additionalProperties":false},"output":{"$schema":"https://json-schema.org/draft/2020-12/schema","anyOf":[{"type":"object","properties":{"description":{"type":"string","format":"byte","contentEncoding":"base64"}},"required":["description"]},{"type":"null"}]}},
}) as Query<{ work_id: string; publication_id: string }, { description: Uint8Array }, "maybeOne", "postgres", import("reylo").PostgresQueryError<{}>> & {
  readonly source: string;
  readonly "~standard": { readonly query: { readonly columns: readonly [{ readonly name: "description"; decode(value: string): Uint8Array }] } };
};
export declare namespace publication {
  type Params = { work_id: string; publication_id: string };
  type Row = { description: Uint8Array };
  type QueryError = import("reylo").PostgresQueryError<{}>;
}

/**
 * ```sql
 * SELECT bytes
 * FROM choice_graph.reader_maps
 * WHERE work_id = :work_id::text AND publication_id = :publication_id::text
 *   AND account_id = :account_id::text AND session_id = :session_id::text AND cursor = :cursor::text
 *   AND octet_length(bytes) <= :maximum::integer;
 * ```
 */
export const readerMap = reylo.definePostgresQuery({
  sql: "SELECT bytes\nFROM choice_graph.reader_maps\nWHERE work_id = :work_id::text AND publication_id = :publication_id::text\n  AND account_id = :account_id::text AND session_id = :session_id::text AND cursor = :cursor::text\n  AND octet_length(bytes) <= :maximum::integer;\n",
  params: ["work_id","publication_id","account_id","session_id","cursor","maximum"],
  cardinality: "maybeOne",
  readOnly: true,
  text: "SELECT bytes\nFROM choice_graph.reader_maps\nWHERE work_id = $1::text AND publication_id = $2::text\n  AND account_id = $3::text AND session_id = $4::text AND cursor = $5::text\n  AND octet_length(bytes) <= $6::integer;",
  order: ["work_id","publication_id","account_id","session_id","cursor","maximum"],
  marks: [[59,61],[89,91],[117,119],[143,145],[165,167],[203,205]],
  inputs: {"work_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"publication_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"account_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"session_id":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"cursor":{"type":{"kind":"text","code_points":[[1,1114111]],"label":"text"},"nullable":false},"maximum":{"type":{"kind":"integer","bits":32,"label":"int4"},"nullable":false}},
  columns: [["bytes","bytes"]],
  row: (v) => ({ "bytes": v[0] }),
  source: "db/queries/reader-map.sql",
  sqlcommenter: true,
  jsonSchema: {"input":{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"work_id":{"type":"string"},"publication_id":{"type":"string"},"account_id":{"type":"string"},"session_id":{"type":"string"},"cursor":{"type":"string"},"maximum":{"type":"integer","format":"int32"}},"required":["work_id","publication_id","account_id","session_id","cursor","maximum"],"additionalProperties":false},"output":{"$schema":"https://json-schema.org/draft/2020-12/schema","anyOf":[{"type":"object","properties":{"bytes":{"type":"string","format":"byte","contentEncoding":"base64"}},"required":["bytes"]},{"type":"null"}]}},
}) as Query<{ work_id: string; publication_id: string; account_id: string; session_id: string; cursor: string; maximum: number }, { bytes: Uint8Array }, "maybeOne", "postgres", import("reylo").PostgresQueryError<{}>> & {
  readonly source: string;
  readonly "~standard": { readonly query: { readonly columns: readonly [{ readonly name: "bytes"; decode(value: string): Uint8Array }] } };
};
export declare namespace readerMap {
  type Params = { work_id: string; publication_id: string; account_id: string; session_id: string; cursor: string; maximum: number };
  type Row = { bytes: Uint8Array };
  type QueryError = import("reylo").PostgresQueryError<{}>;
}
