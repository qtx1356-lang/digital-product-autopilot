export function decodeCustomerExecutionCursor(value) {
  if (typeof value !== "string" || value.length > 500) return null;
  const parts = value.split("~");
  if (parts.length !== 2) return null;
  let createdAt, id;
  try { createdAt = decodeURIComponent(parts[0]); id = decodeURIComponent(parts[1]); } catch { return null; }
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z)?$/.test(createdAt) ||
      !Number.isFinite(Date.parse(createdAt.replace(" ", "T") + (createdAt.endsWith("Z") ? "" : "Z"))) ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  return { createdAt, id };
}
export function encodeCustomerExecutionCursor(row) {
  if (!row || typeof row.created_at !== "string" || typeof row.id !== "string") return null;
  const value = encodeURIComponent(row.created_at) + "~" + encodeURIComponent(row.id);
  return decodeCustomerExecutionCursor(value) ? value : null;
}
