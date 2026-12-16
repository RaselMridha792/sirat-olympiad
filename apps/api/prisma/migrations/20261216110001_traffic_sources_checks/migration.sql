-- Traffic sources (M11): the stored campaign values keep the shape the API writes (normalizeUtmValue in
-- packages/shared/src/traffic.ts), so a report never shows a stray value. Hand-written and kept apart from the
-- generated *_traffic_sources migration. Names are explicit so test/traffic-sources.int-spec.ts can assert them.
-- A medium or campaign is kept only with a source (the cookie has none without it).

ALTER TABLE "pending_registrations"
  ADD CONSTRAINT "pending_registrations_utm_check" CHECK (
    ("utm_source" IS NULL OR "utm_source" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_medium" IS NULL OR "utm_medium" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_campaign" IS NULL OR "utm_campaign" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_source" IS NOT NULL OR ("utm_medium" IS NULL AND "utm_campaign" IS NULL))
  );

ALTER TABLE "users"
  ADD CONSTRAINT "users_utm_check" CHECK (
    ("utm_source" IS NULL OR "utm_source" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_medium" IS NULL OR "utm_medium" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_campaign" IS NULL OR "utm_campaign" ~ '^[a-z0-9][a-z0-9._-]{0,49}$')
    AND ("utm_source" IS NOT NULL OR ("utm_medium" IS NULL AND "utm_campaign" IS NULL))
  );
