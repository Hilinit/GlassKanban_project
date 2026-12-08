ALTER TABLE boards ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS duration_workdays INTEGER
    CHECK (duration_workdays IS NULL OR duration_workdays BETWEEN 1 AND 10000);

DO $migration$
BEGIN
    IF to_regclass('public.board_dependencies') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'board_dependencies'
             AND column_name = 'depends_on_board_id'
       ) THEN
        IF to_regclass('public.board_dependencies_legacy_017') IS NOT NULL THEN
            RAISE EXCEPTION 'Legacy board_dependencies table backup already exists';
        END IF;
        ALTER TABLE public.board_dependencies RENAME TO board_dependencies_legacy_017;
    END IF;
END
$migration$;

CREATE TABLE IF NOT EXISTS board_dependencies (
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    depends_on_board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    PRIMARY KEY (board_id, depends_on_board_id),
    CHECK (board_id <> depends_on_board_id)
);

DROP INDEX IF EXISTS public.idx_board_dependencies_predecessor;

CREATE INDEX idx_board_dependencies_predecessor
    ON board_dependencies(depends_on_board_id);

WITH ordered_boards AS (
    SELECT id, workspace_id,
           LAG(id) OVER (PARTITION BY workspace_id ORDER BY position, id) AS previous_id
    FROM boards
)
UPDATE boards AS board
SET start_date = COALESCE(board.start_date, predecessor.due_date, board.created_at::date)
FROM ordered_boards AS ordered
LEFT JOIN boards AS predecessor ON predecessor.id = ordered.previous_id
WHERE board.id = ordered.id;
