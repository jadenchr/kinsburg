-- New Year resolutions (shared/newyear.mjs): the latest one each resident commented. Only 'shown'
-- ones are public; 'held' waits for the owner, 'hidden' was taken down by the owner.
CREATE TABLE resolutions (
  year       INTEGER NOT NULL,
  handle     TEXT NOT NULL,
  text       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('shown', 'held', 'hidden')),
  why        TEXT,               -- why the filter held it: rude, personal, unreadable
  comment_id TEXT NOT NULL,
  at         TEXT NOT NULL,      -- when it was commented; a later comment replaces it
  PRIMARY KEY (year, handle)
);
