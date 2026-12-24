export function summarizeCustomerExecutionHealth(rows = []) {
  const summary = { total: 0, completed: 0, failed: 0, running: 0, stale_running: 0, latest_at: null, oldest_stale_at: null };
  for (const row of Array.isArray(rows) ? rows : []) {
    const count = Number(row?.count);
    if (!Number.isSafeInteger(count) || count < 0) continue;
    summary.total = Math.min(Number.MAX_SAFE_INTEGER, summary.total + count);
    if (Object.prototype.hasOwnProperty.call(summary, row?.status)) {
      summary[row.status] = Math.min(Number.MAX_SAFE_INTEGER, summary[row.status] + count);
    }
    const staleCount = Number(row?.stale_count ?? 0);
    if (row?.status === "running" && Number.isSafeInteger(staleCount) && staleCount >= 0) {
      summary.stale_running = Math.min(Number.MAX_SAFE_INTEGER, staleCount);
      if (typeof row?.oldest_stale_at === "string" && row.oldest_stale_at.length <= 40) summary.oldest_stale_at = row.oldest_stale_at;
    }
    if (typeof row?.latest_at === "string" && row.latest_at.length <= 40 && (!summary.latest_at || row.latest_at > summary.latest_at)) {
      summary.latest_at = row.latest_at;
    }
  }
  return summary;
}
