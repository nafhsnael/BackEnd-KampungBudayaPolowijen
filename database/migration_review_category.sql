ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS category TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reviews_category_check'
      AND conrelid = 'reviews'::regclass
  ) THEN
    ALTER TABLE reviews
      ADD CONSTRAINT reviews_category_check
      CHECK (category IS NULL OR category IN ('umkm', 'event', 'paket_kunjungan'));
  END IF;
END;
$$;
