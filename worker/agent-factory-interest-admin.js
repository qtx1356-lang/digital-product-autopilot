export function normalizeMarketplaceInterestStatus(value) {
  if (typeof value !== "string") throw new Error("Choose a supported interest status.");
  const status = value.trim();
  if (!["notified", "unsubscribed"].includes(status)) throw new Error("Choose a supported interest status.");
  return status;
}
