-- Make inbound BusinessFix reply handling safe to retry after partial failures.
ALTER TABLE business_outreach_drafts ADD COLUMN source_reply_message_id TEXT;

-- A Gmail message can only be recorded once as a business lead reply.
DELETE FROM business_channel_events
WHERE channel='email'
  AND event_type='reply_received'
  AND provider_message_id IS NOT NULL
  AND rowid NOT IN (
    SELECT MIN(rowid)
    FROM business_channel_events
    WHERE channel='email'
      AND event_type='reply_received'
      AND provider_message_id IS NOT NULL
    GROUP BY provider_message_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_business_reply_message_once
ON business_channel_events(provider_message_id)
WHERE channel='email' AND event_type='reply_received' AND provider_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_business_reply_draft_message_once
ON business_outreach_drafts(source_reply_message_id)
WHERE source_reply_message_id IS NOT NULL;