-- Learning resources (S16): the rules the API checks, kept by the database too, and the students' list index.
-- Hand-written and kept apart from the generated *_learning_resources migration, so regenerating that one never loses
-- them. Prisma ignores CHECKs and partial indexes when diffing. Names are explicit so
-- test/learning-resources.int-spec.ts can assert them.

ALTER TABLE "learning_resources"
  ADD CONSTRAINT "learning_resources_kind_check" CHECK ("kind" IN ('course', 'video', 'document', 'link')),
  ADD CONSTRAINT "learning_resources_title_length_check" CHECK (char_length("title") BETWEEN 3 AND 150),
  ADD CONSTRAINT "learning_resources_description_length_check" CHECK (
    "description" IS NULL OR char_length("description") BETWEEN 1 AND 1000
  ),
  -- https only: a student's browser opens it from the dashboard (the API also refuses credentials and odd hosts)
  ADD CONSTRAINT "learning_resources_url_check" CHECK (
    char_length("url") <= 2000 AND "url" LIKE 'https://%' AND "url" !~ '\s'
  ),
  ADD CONSTRAINT "learning_resources_position_check" CHECK ("position" BETWEEN 0 AND 9999),
  ADD CONSTRAINT "learning_resources_archived_after_created_check" CHECK (
    "archived_at" IS NULL OR "archived_at" >= "created_at"
  );

-- The students' list: not archived, in the admins' order (queries must repeat the predicate to use it).
CREATE INDEX "learning_resources_live_position_idx" ON "learning_resources" ("position", "created_at", "id")
  WHERE "archived_at" IS NULL;
