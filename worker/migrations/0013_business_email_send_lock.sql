-- Prevent duplicate BusinessFix AI email sends, including concurrent requests.
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_email_single_send
ON business_channel_events(business_id)
WHERE channel='email' AND event_type IN ('send_started','message_accepted');
