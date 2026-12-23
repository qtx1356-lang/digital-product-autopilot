export function normalizeMarketplaceInterest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Send a valid request.");
  if (String(body.website || "").trim()) throw new Error("Request could not be accepted.");
  if (body.consent !== true) throw new Error("Please consent to one launch-availability email.");
  const email = String(body.email || "").trim();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  const emailNormalized = email.toLowerCase();
  return { email: email.slice(0,254), emailNormalized };
}
