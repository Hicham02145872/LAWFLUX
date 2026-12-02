CREATE TABLE clients (
    id UUID PRIMARY KEY,
    cabinet_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL CHECK (length(trim(name)) > 0),
    email VARCHAR(255),
    phone VARCHAR(80),
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (id, cabinet_id)
);
CREATE INDEX idx_clients_cabinet ON clients (cabinet_id, name);

ALTER TABLE case_records ADD COLUMN client_id UUID;
ALTER TABLE case_records ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE case_records ADD CONSTRAINT fk_case_client FOREIGN KEY (client_id, cabinet_id) REFERENCES clients (id, cabinet_id);
CREATE INDEX idx_case_client ON case_records (cabinet_id, client_id);

CREATE TABLE case_tasks (
    id UUID PRIMARY KEY,
    cabinet_id UUID NOT NULL,
    case_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL CHECK (length(trim(title)) > 0),
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (case_id, cabinet_id) REFERENCES case_records (id, cabinet_id)
);
CREATE INDEX idx_case_tasks_case ON case_tasks (cabinet_id, case_id);

CREATE TABLE case_comments (
    id UUID PRIMARY KEY,
    cabinet_id UUID NOT NULL,
    case_id UUID NOT NULL,
    author_id UUID NOT NULL,
    body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 5000),
    visibility VARCHAR(16) NOT NULL CHECK (visibility IN ('INTERNAL', 'SHARED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (case_id, cabinet_id) REFERENCES case_records (id, cabinet_id)
);
CREATE INDEX idx_case_comments_case ON case_comments (cabinet_id, case_id, created_at);

CREATE TABLE case_history (
    id UUID PRIMARY KEY,
    cabinet_id UUID NOT NULL,
    case_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (case_id, cabinet_id) REFERENCES case_records (id, cabinet_id)
);
CREATE INDEX idx_case_history_case ON case_history (cabinet_id, case_id, created_at);
