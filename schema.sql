-- Run once in a dedicated database. A row represents one isolated experiment.
CREATE TABLE IF NOT EXISTS lastseat_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner integer,
    version integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- A single fixed window shared across public API instances.
CREATE TABLE IF NOT EXISTS lastseat_window (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    bucket timestamptz NOT NULL,
    runs integer NOT NULL
);
