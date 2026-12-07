ALTER TABLE workspace_members
    ADD COLUMN IF NOT EXISTS job_titles TEXT[] NOT NULL DEFAULT '{}'::text[];

UPDATE workspace_members
SET job_titles = ARRAY[job_title]::text[]
WHERE job_title <> '' AND cardinality(job_titles) = 0;