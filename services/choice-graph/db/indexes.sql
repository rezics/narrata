CREATE INDEX IF NOT EXISTS narrative_edge_from_node
  ON choice_graph.narrative_edge (artifact, version, source_node, edge_no);
