SELECT bytes
FROM choice_graph.reader_maps
WHERE work_id = :work_id::text AND publication_id = :publication_id::text
  AND account_id = :account_id::text AND session_id = :session_id::text AND cursor = :cursor::text
  AND octet_length(bytes) <= :maximum::integer;
