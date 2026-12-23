-- Allow listings that are not demo data. Existing rows are not changed.
BEGIN;
ALTER TABLE listings DROP CONSTRAINT listing_values;
ALTER TABLE listings ADD CONSTRAINT listing_values CHECK (
 version > 0 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND
 (year IS NULL OR year BETWEEN 1900 AND 2100) AND
 (odometer_km IS NULL OR odometer_km >= 0) AND
 (asking_price_paise IS NULL OR asking_price_paise > 0) AND
 (ownership_count IS NULL OR ownership_count > 0) AND
 (city IS NULL OR length(btrim(city)) > 0)
);
COMMIT;
