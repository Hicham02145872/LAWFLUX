ALTER TABLE case_tasks ADD COLUMN assignee_id UUID;
ALTER TABLE case_tasks ADD COLUMN priority VARCHAR(12) NOT NULL DEFAULT 'NORMAL'
    CHECK (priority IN ('LOW', 'NORMAL', 'HIGH'));
CREATE INDEX idx_case_tasks_assignee ON case_tasks (cabinet_id, assignee_id, due_at);
