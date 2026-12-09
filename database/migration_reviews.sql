CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  category TEXT CHECK (category IS NULL OR category IN ('umkm', 'event', 'paket_kunjungan')),
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL CHECK (length(btrim(comment)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_created_at
  ON reviews (created_at DESC, id DESC);
