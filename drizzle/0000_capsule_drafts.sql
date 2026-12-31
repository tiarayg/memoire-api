-- Additive, backwards-compatible capsule lifecycle columns.
-- Existing rows remain final capsules; no user data is removed or rewritten.
ALTER TABLE "capsules"
  ADD COLUMN IF NOT EXISTS "capsule_type" varchar(20) NOT NULL DEFAULT 'group';

ALTER TABLE "capsules"
  ADD COLUMN IF NOT EXISTS "is_draft" boolean NOT NULL DEFAULT false;

ALTER TABLE "capsules"
  ALTER COLUMN "date_open" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'capsules_final_date_open_required'
      AND conrelid = 'capsules'::regclass
  ) THEN
    ALTER TABLE "capsules"
      ADD CONSTRAINT "capsules_final_date_open_required"
      CHECK ("is_draft" OR "date_open" IS NOT NULL) NOT VALID;
  END IF;
END
$$;
