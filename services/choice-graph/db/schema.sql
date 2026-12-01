CREATE SCHEMA IF NOT EXISTS choice_graph;

CREATE TABLE IF NOT EXISTS choice_graph.publications (
  work_id text NOT NULL CHECK (char_length(work_id) BETWEEN 1 AND 256),
  publication_id text NOT NULL CHECK (publication_id ~ '^[0-9a-f]{64}$'),
  artifact_id text NOT NULL CHECK (artifact_id ~ '^artifact:[0-9a-f]{64}$'),
  description bytea NOT NULL CHECK (octet_length(description) BETWEEN 1 AND 4194304),
  PRIMARY KEY (work_id, publication_id)
);

CREATE TABLE IF NOT EXISTS choice_graph.objects (
  work_id text NOT NULL,
  publication_id text NOT NULL,
  object_id text NOT NULL CHECK (object_id ~ '^[0-9a-f]{64}$'),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 56 AND 536870912),
  PRIMARY KEY (work_id, publication_id, object_id),
  FOREIGN KEY (work_id, publication_id) REFERENCES choice_graph.publications(work_id, publication_id)
);

CREATE TABLE IF NOT EXISTS choice_graph.reader_maps (
  work_id text NOT NULL,
  publication_id text NOT NULL,
  account_id text NOT NULL CHECK (char_length(account_id) BETWEEN 1 AND 256),
  session_id text NOT NULL CHECK (char_length(session_id) BETWEEN 1 AND 256),
  cursor text NOT NULL CHECK (cursor ~ '^commit:[0-9a-f]{64}$'),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 8388608),
  PRIMARY KEY (work_id, publication_id, account_id, session_id, cursor),
  FOREIGN KEY (work_id, publication_id) REFERENCES choice_graph.publications(work_id, publication_id)
);
