-- sub-merge-cf D1 schema.
-- The Worker also creates these tables automatically on first request,
-- so running this file by hand is optional (wrangler d1 execute).
CREATE TABLE IF NOT EXISTS config (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  kind TEXT,
  content TEXT,
  prefix TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  enabled INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  created_at INTEGER,
  last_fetch_at INTEGER,
  last_status TEXT,
  last_count INTEGER DEFAULT 0,
  parsed_nodes TEXT DEFAULT '[]',
  content_hash TEXT DEFAULT '',
  rules TEXT DEFAULT '',
  exclude_regex TEXT DEFAULT '',
  include_regex TEXT DEFAULT '',
  rename_rules TEXT DEFAULT '',
  flow_info TEXT DEFAULT '',
  token TEXT DEFAULT '',
  options TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  remark TEXT DEFAULT '',
  token TEXT UNIQUE,
  enabled INTEGER DEFAULT 1,
  sort INTEGER DEFAULT 0,
  created_at INTEGER,
  dedupe TEXT DEFAULT 'connection',
  sort_nodes TEXT DEFAULT 'original'
);

CREATE TABLE IF NOT EXISTS subscription_sources (
  subscription_id INTEGER,
  source_id INTEGER,
  PRIMARY KEY (subscription_id, source_id)
);

CREATE TABLE IF NOT EXISTS short_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  url TEXT,
  clicks INTEGER DEFAULT 0,
  created_at INTEGER
);
