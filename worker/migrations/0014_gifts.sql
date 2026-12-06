-- One-off gifts to everyone in town (worker/src/gifts.ts), e.g. 'christmas-2026': 150 town coins.
-- The primary key is what makes a gift happen once per resident, however often the cron runs.
CREATE TABLE gifts (
  gift   TEXT NOT NULL,
  handle TEXT NOT NULL,
  paid   INTEGER NOT NULL DEFAULT 0,
  at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (gift, handle)
);
CREATE INDEX gifts_unpaid ON gifts (gift, paid);
