const BLOCKED_HOSTS = new Set(["localhost", "localhost.localdomain"]);
const CONTACT_HINT = /contact|enquir|quote|appointment|booking|admission|consult|message|request|callback/i;
const CAPTCHA_HINT = /captcha|recaptcha|hcaptcha|turnstile|cf-turnstile|g-recaptcha/i;
const UNSAFE_FIELD = /pass(word)?|credit.?card|card.?number|cvv|cvc|iban|routing|account.?number|social.?security|otp|one.?time.?code|token|secret|auth/i;

function attrs(source = "") {
  const result = {};
  const pattern = /([:\w-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
  let match;
  while ((match = pattern.exec(source))) {
    result[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? "").trim();
  }
  return result;
}

function safeActionUrl(value, pageUrl) {
  try {
    const page = new URL(pageUrl);
    const target = new URL(value || page.pathname, page);
    const host = target.hostname.toLowerCase();
    if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) return null;
    if (target.origin !== page.origin) return null;
    if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) return null;
    target.hash = "";
    return target.toString();
  } catch {
    return null;
  }
}

function fieldMetadata(tag, source) {
  const a = attrs(source);
  const tagName = tag.toLowerCase();
  const type = tagName === "textarea" ? "textarea" : tagName === "select" ? "select" : (a.type || "text").toLowerCase();
  if (tagName === "input" && type === "hidden") return null;
  const name = a.name || a.id || "";
  if (!name || a.disabled !== undefined) return null;
  if (UNSAFE_FIELD.test(name) || UNSAFE_FIELD.test(a.autocomplete || "")) return { unsafe: true, name: name.slice(0, 80), type };
  const allowed = new Set(["text", "email", "tel", "textarea", "select"]);
  if (!allowed.has(type)) return { unsupported: true, name: name.slice(0, 80), type };
  return {
    name: name.slice(0, 80),
    type,
    required: a.required !== undefined || a["aria-required"] === "true",
    labelHint: String(a.placeholder || a["aria-label"] || a.id || name).replace(/\s+/g, " ").slice(0, 100)
  };
}

/**
 * Extracts metadata for ordinary same-origin business enquiry forms.
 * It intentionally never returns hidden-field values or submits anything.
 */
export function discoverContactForms(html, pageUrl) {
  const source = String(html || "").slice(0, 350000);
  const forms = [];
  const formPattern = /<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi;
  let match;
  while ((match = formPattern.exec(source)) && forms.length < 8) {
    const formAttrs = attrs(match[1]);
    const body = match[2];
    const hints = [formAttrs.id, formAttrs.name, formAttrs.action, formAttrs.class, formAttrs["aria-label"]].join(" ");
    const fields = [];
    let unsafe = false;
    let unsupported = false;
    const fieldPattern = /<(input|textarea|select)\b([^>]*)>/gi;
    let fieldMatch;
    while ((fieldMatch = fieldPattern.exec(body)) && fields.length < 30) {
      const meta = fieldMetadata(fieldMatch[1], fieldMatch[2]);
      if (!meta) continue;
      if (meta.unsafe) { unsafe = true; continue; }
      if (meta.unsupported) { unsupported = true; continue; }
      if (!fields.some(field => field.name === meta.name)) fields.push(meta);
    }
    const action = safeActionUrl(formAttrs.action, pageUrl);
    const captchaDetected = CAPTCHA_HINT.test(body) || CAPTCHA_HINT.test(hints);
    const hasMessage = fields.some(field => field.type === "textarea" || /message|question|details|enquiry|inquiry/i.test(field.name));
    const hasContact = fields.some(field => field.type === "email" || field.type === "tel" || /email|phone|name/i.test(field.name));
    const contactLike = CONTACT_HINT.test(hints) || (hasMessage && hasContact);
    if (!contactLike) continue;
    forms.push({
      formIndex: forms.length,
      pageUrl: new URL(pageUrl).toString(),
      actionUrl: action,
      method: (formAttrs.method || "get").toLowerCase() === "post" ? "post" : "get",
      fields,
      captchaDetected,
      unsafeFieldsDetected: unsafe,
      unsupportedFieldsDetected: unsupported,
      readyForOwnerReview: Boolean(action && fields.length && !captchaDetected && !unsafe && !unsupported),
      blockedReason: !action ? "Form action is not a safe same-origin public URL."
        : captchaDetected ? "CAPTCHA or anti-bot challenge requires manual completion."
        : unsafe ? "Sensitive fields detected; automatic handling is blocked."
        : unsupported ? "Unsupported field types detected; manual review is required."
        : !fields.length ? "No supported contact fields were detected."
        : null
    });
  }
  return forms;
}
