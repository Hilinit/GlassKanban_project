ALTER TABLE boards ADD COLUMN IF NOT EXISTS position INTEGER;

WITH ordered_boards AS (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY workspace_id ORDER BY id) - 1 AS position
    FROM boards
)
UPDATE boards AS board
SET position = ordered_boards.position
FROM ordered_boards
WHERE board.id = ordered_boards.id;

ALTER TABLE boards ALTER COLUMN position SET DEFAULT 0;
ALTER TABLE boards ALTER COLUMN position SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_boards_workspace_position
    ON boards(workspace_id, position, id);
