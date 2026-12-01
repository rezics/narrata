SELECT bytes
FROM choice_graph.objects
WHERE work_id = :work_id::text AND publication_id = :publication_id::text
  AND object_id = :object_id::text AND octet_length(bytes) <= :maximum::integer;
