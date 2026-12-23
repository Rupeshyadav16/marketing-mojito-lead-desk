-- Repair notes whose content was not copied by migration 003.
UPDATE notes
SET content = body
WHERE content IS NULL;

-- Prevent duplicate enquiry submissions.
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_submission_id
ON leads(submission_id)
WHERE submission_id IS NOT NULL AND submission_id <> '';

-- Improve lead listing and daily summary queries.
CREATE INDEX IF NOT EXISTS idx_leads_created_at
ON leads(created_at);

CREATE INDEX IF NOT EXISTS idx_leads_team_owner_created
ON leads(team, owner_id, created_at);

-- Improve notes lookup.
CREATE INDEX IF NOT EXISTS idx_notes_lead_id
ON notes(lead_id);