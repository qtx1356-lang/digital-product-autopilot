const toHex = bytes => [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
const safeEqual = (left, right) => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
};

export async function verifyWhatsAppWebhookSignature(rawBody, signature, appSecret) {
  if (!appSecret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
    const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
    return safeEqual("sha256=" + toHex(digest), signature.toLowerCase());
  } catch { return false; }
}

export async function processWhatsAppStatusWebhook(env, payload) {
  const summary = { received: 0, updated: 0, unmatched: 0, ignored: 0 };
  for (const entry of payload.entry || []) for (const change of entry.changes || []) {
    const statuses = change.value?.statuses || [];
    for (const item of statuses) {
      summary.received++;
      const messageId = String(item.id || "");
      const providerStatus = String(item.status || "").toLowerCase();
      const statusMap = { sent:"sent", delivered:"delivered", read:"read", failed:"delivery_failed" };
      const mapped = statusMap[providerStatus];
      if (!messageId || !mapped) { summary.ignored++; continue; }
      const event = await env.DB.prepare("SELECT id,business_id,details_json FROM business_channel_events WHERE channel='whatsapp' AND provider_message_id=? LIMIT 1").bind(messageId).first();
      if (!event) { summary.unmatched++; continue; }
      let details = {};
      try { details = JSON.parse(event.details_json || "{}"); } catch {}
      details.delivery = {
        status: mapped,
        providerStatus,
        timestamp: String(item.timestamp || ""),
        errors: Array.isArray(item.errors) ? item.errors.slice(0,3).map(error => ({code:error.code || null,title:String(error.title || "").slice(0,160),message:String(error.message || "").slice(0,300)})) : []
      };
      await env.DB.prepare("UPDATE business_channel_events SET status=?,details_json=? WHERE id=?").bind(mapped,JSON.stringify(details),event.id).run();
      summary.updated++;
    }
  }
  return summary;
}
