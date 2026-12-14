-- Speed up WhatsApp delivery receipt matching and Gmail reply/bounce summaries.
CREATE INDEX IF NOT EXISTS idx_business_channel_provider_message
ON business_channel_events(channel, provider_message_id)
WHERE provider_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_business_channel_event_business_type
ON business_channel_events(business_id, channel, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_business_channel_event_scan
ON business_channel_events(channel, event_type, created_at DESC)
WHERE provider_message_id IS NOT NULL;
