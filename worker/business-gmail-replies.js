const header = (message, name) => (message.payload?.headers || []).find(item => String(item.name || "").toLowerCase() === name)?.value || "";
const emailFrom = value => {
  const match = String(value || "").match(/<([^>]+)>/) || String(value || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i);
  return String(match?.[1] || match?.[0] || "").trim().toLowerCase();
};
const classify = (subject, snippet) => {
  const text = (String(subject || "") + " " + String(snippet || "")).toLowerCase();
  if (/\\b(unsubscribe|out of office|automatic reply|auto-reply|do not reply)\\b/.test(text)) return "automated";
  if (/\\b(not interested|no thanks|do not contact|remove me)\\b/.test(text)) return "negative";
  if (/\\b(accept|accepted|let us proceed|start the project|you are hired|would like to hire|go ahead|proceed with your proposal)\\b/.test(text)) return "positive";
  if (/\\b(price|how much|timeline|deadline|portfolio|sample|deliverables|can you|could you|please share)\\b/.test(text)) return "question";
  return "needs_review";
};

/**
 * Checks Gmail threads for owner-approved BusinessFix emails.
 * A deterministic event ID makes repeated polling idempotent without altering the original send event.
 */
export async function checkBusinessGmailReplies(env, headers, ownerEmail) {
  const rows = await env.DB.prepare(
    "SELECT id,business_id,recipient,provider_message_id FROM business_channel_events WHERE channel='email' AND event_type='message_accepted' AND provider_message_id IS NOT NULL ORDER BY created_at DESC LIMIT 100"
  ).all();
  const result = { checked: 0, repliesFound: 0, bouncesFound: 0, failures: 0, replies: [], bounces: [] };
  for (const sent of rows.results || []) {
    result.checked++;
    try {
      const sentResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(sent.provider_message_id) + "?format=metadata", { headers });
      if (!sentResponse.ok) { result.failures++; continue; }
      const sentMessage = await sentResponse.json();
      if (!sentMessage.threadId) { result.failures++; continue; }
      const threadResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/threads/" + encodeURIComponent(sentMessage.threadId) + "?format=metadata&metadataHeaders=From&metadataHeaders=Date&metadataHeaders=Subject", { headers });
      if (!threadResponse.ok) { result.failures++; continue; }
      const thread = await threadResponse.json();
      const messages = thread.messages || [];
      const sentIndex = messages.findIndex(message => message.id === sent.provider_message_id);
      if (sentIndex < 0) { result.failures++; continue; }
      const later = messages.slice(sentIndex + 1);
      const bounce = later.find(message => {
        const from = header(message, "from");
        const subject = header(message, "subject");
        return /(mailer-daemon|postmaster|mail delivery subsystem)/i.test(from) &&
          /(delivery status notification|undeliver|delivery failure|address not found|mail delivery failed)/i.test(subject + " " + String(message.snippet || ""));
      });
      if (bounce) {
        const subject = header(bounce, "subject") || "Delivery failure";
        const snippet = String(bounce.snippet || "The recipient mail server reported a delivery failure.").slice(0, 500);
        const receivedAt = new Date(Number(bounce.internalDate || Date.now())).toISOString();
        const id = "business-bounce:" + bounce.id;
        const inserted = await env.DB.prepare(
          "INSERT OR IGNORE INTO business_channel_events (id,business_id,channel,event_type,recipient,status,provider_message_id,details_json) VALUES (?,?,'email','bounce_detected',?,'bounced',?,?)"
        ).bind(id,sent.business_id,sent.recipient,bounce.id,JSON.stringify({parentMessageId:sent.provider_message_id,subject,snippet,receivedAt})).run();
        if (Number(inserted.meta?.changes || 0) === 1) {
          result.bouncesFound++;
          result.bounces.push({ businessId: sent.business_id, subject, snippet, receivedAt });
        }
        continue;
      }
      const inbound = later.filter(message => {
        const sender = emailFrom(header(message, "from"));
        return sender && sender !== String(ownerEmail || "").toLowerCase();
      });
      if (!inbound.length) continue;
      const latest = inbound[inbound.length - 1];
      const from = header(latest, "from") || sent.recipient || "Client";
      const subject = header(latest, "subject") || "Business proposal reply";
      const snippet = String(latest.snippet || "").slice(0, 500);
      const receivedAt = header(latest, "date") || new Date(Number(latest.internalDate || Date.now())).toISOString();
      const classification = classify(subject, snippet);
      const id = "business-reply:" + latest.id;
      const inserted = await env.DB.prepare(
        "INSERT OR IGNORE INTO business_channel_events (id,business_id,channel,event_type,recipient,status,provider_message_id,details_json) VALUES (?,?,'email','reply_received',?,?,?,?)"
      ).bind(id,sent.business_id,from,classification,latest.id,JSON.stringify({parentMessageId:sent.provider_message_id,subject,snippet,receivedAt,classification})).run();
      if (Number(inserted.meta?.changes || 0) === 1) {
        result.repliesFound++;
        result.replies.push({ businessId: sent.business_id, from, subject, snippet, receivedAt, classification });
      }
    } catch { result.failures++; }
  }
  return result;
}
