const SAFE_TYPES = new Set(["text", "email", "tel", "textarea"]);
const SENSITIVE = /pass(word)?|credit.?card|card.?number|cvv|cvc|iban|routing|account.?number|social.?security|otp|one.?time.?code|token|secret|auth/i;

function safePublicHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host)) return false;
  const match = host.match(/^172\.(\d+)\./);
  if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) return false;
  if (host === "0.0.0.0" || host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return false;
  return !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !host.includes(":");
}

/**
 * Validates an owner-approved contact-form submission and creates a safe
 * URL-encoded POST plan. This function performs no network request.
 */
export function prepareContactFormSubmission({ form, pageUrl, values, approved, lawfulBasisConfirmed, lawfulBasis, idempotencyKey }) {
  if (approved !== true) throw new Error("Owner approval is required before a contact form can be submitted.");
  if (lawfulBasisConfirmed !== true || !["consent", "legitimate_interest", "existing_relationship", "other"].includes(lawfulBasis)) {
    throw new Error("A confirmed lawful basis is required before submission.");
  }
  if (!form || form.readyForOwnerReview !== true || form.captchaDetected || form.unsafeFieldsDetected || form.unsupportedFieldsDetected) {
    throw new Error("This form is blocked or is not ready for owner review.");
  }
  if (form.method !== "post") throw new Error("Only POST enquiry forms can be submitted; GET forms are blocked.");
  if (!idempotencyKey || String(idempotencyKey).length < 16 || String(idempotencyKey).length > 128) {
    throw new Error("A valid idempotency key is required.");
  }
  let page, action;
  try { page = new URL(pageUrl); action = new URL(form.actionUrl); } catch { throw new Error("Invalid contact form URL."); }
  if (!["https:", "http:"].includes(page.protocol) || page.username || page.password ||
      action.origin !== page.origin || !["https:", "http:"].includes(action.protocol) ||
      action.username || action.password || !safePublicHost(action.hostname)) {
    throw new Error("Cross-origin, private, or unsafe form destinations are blocked.");
  }
  if (!Array.isArray(form.fields) || !form.fields.length || form.fields.length > 30) throw new Error("Unsupported contact form field metadata.");
  const supplied = values && typeof values === "object" && !Array.isArray(values) ? values : {};
  const body = new URLSearchParams();
  const seen = new Set();
  for (const field of form.fields) {
    const name = String(field?.name || "");
    const type = String(field?.type || "");
    if (!name || name.length > 80 || SENSITIVE.test(name) || !SAFE_TYPES.has(type) || seen.has(name)) {
      throw new Error("A field is unsafe or unsupported; automatic submission is blocked.");
    }
    seen.add(name);
    const raw = supplied[name];
    const value = raw == null ? "" : String(raw);
    if (field.required && !value.trim()) throw new Error("Required field is missing: " + name);
    if (value.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new Error("Field value is too long or contains invalid control characters.");
    if (value) body.append(name, value);
  }
  for (const key of Object.keys(supplied)) {
    if (!seen.has(key)) throw new Error("Unexpected form field supplied: " + key);
  }
  return {
    method: "POST",
    url: action.toString(),
    contentType: "application/x-www-form-urlencoded;charset=UTF-8",
    body: body.toString(),
    idempotencyKey: String(idempotencyKey),
    lawfulBasis,
    requiresOwnerApproval: false
  };
}
