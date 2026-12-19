-- Kinsburg Doomsday (shared/doomsday.mjs): residents drawn at random for a round, and the side and
-- role each one got by commenting HERO or VILLAIN. The running round itself is meta 'doomsday'.
CREATE TABLE doomsday_cast (
  round      TEXT NOT NULL,
  handle     TEXT NOT NULL,
  side       TEXT CHECK (side IN ('hero', 'villain')), -- NULL until they answer
  role       INTEGER,                                  -- index into HEROES / VILLAINS
  comment_id TEXT,
  drawn_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  chosen_at  TEXT,
  PRIMARY KEY (round, handle)
);
