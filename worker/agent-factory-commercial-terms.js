const FIELDS = Object.freeze(["license","support","updates","refunds","cancellation","data"]);

export function normalizeAgentFactoryCommercialTerms(value = {}) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(FIELDS.map(key => {
    const raw = typeof source[key] === "string" ? source[key] : "";
    const clean = raw.replace(/[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]/g, "").trim().slice(0, 1200);
    return [key, clean];
  }));
}
