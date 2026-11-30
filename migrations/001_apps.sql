CREATE TABLE IF NOT EXISTS apps (
  slug varchar(80) PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
  version varchar(80) CHECK (length(trim(version)) > 0),
  url varchar(4096),
  CHECK ((version IS NULL) = (url IS NULL))
);
