-- Prevent duplicate or concurrent WhatsApp sends for the same business.
-- A failed/interrupted attempt is changed to send_failed, which releases the lock.
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_whatsapp_single_send
ON business_channel_events(business_id)
WHERE channel='whatsapp' AND event_type IN ('send_started','message_accepted');
