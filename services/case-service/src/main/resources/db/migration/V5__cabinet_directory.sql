CREATE TABLE cabinet_directory (
    cabinet_id UUID NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    member_role VARCHAR(20) NOT NULL CHECK (member_role IN ('lawyer', 'assistant', 'client', 'cabinet_manager')),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (cabinet_id, user_id)
);
CREATE INDEX idx_cabinet_directory_role ON cabinet_directory (cabinet_id, member_role, display_name);
