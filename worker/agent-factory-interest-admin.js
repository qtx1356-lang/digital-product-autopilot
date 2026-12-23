export function normalizeMarketplaceInterestStatus(value) {
  const status = String(value || "").trim();
  if (!["notified", "unsubscribed"].includes(status)) throw new Error("Choose a supported interest status.");
  return status;
}
