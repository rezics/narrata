SELECT description
FROM choice_graph.publications
WHERE work_id = :work_id::text AND publication_id = :publication_id::text;
