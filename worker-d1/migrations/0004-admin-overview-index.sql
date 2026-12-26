-- Cover exact bounded retained-case aggregates; no private text or identity projections.
CREATE INDEX IF NOT EXISTS cases_overview_idx ON cases(status,kind,priority,created);
