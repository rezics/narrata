SELECT
  e.edge_no::text AS edge_number,
  'node:' || encode(e.source_node, 'hex') AS source,
  'node:' || encode(e.target_node, 'hex') AS target,
  e.kind::integer AS kind
FROM choice_graph.publications AS p
JOIN choice_graph.narrative_edge AS e
  ON e.artifact = decode(substring(p.artifact_id FROM 10), 'hex') AND e.version = 1
WHERE p.work_id = :work_id::text AND p.publication_id = :publication_id::text
  AND e.source_node = decode(:source_id::text, 'hex')
  AND e.edge_no > :after_edge::bigint
ORDER BY e.edge_no
LIMIT :page_size::integer;
