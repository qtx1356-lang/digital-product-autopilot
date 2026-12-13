const MAX_SCOPE_LENGTH = 10000;

export function validateBusinessProjectConversion(input = {}) {
  if (input.approved !== true) throw new Error("Explicit owner approval is required before creating a client project.");
  const name = String(input.name || "").trim();
  const clientName = String(input.clientName || "").trim();
  const scope = String(input.scope || "").trim();
  const amount = Number(input.amount);
  const dueDate = String(input.dueDate || "").trim();
  if (!name || name.length > 160) throw new Error("Project name is required and must be 160 characters or fewer.");
  if (!clientName || clientName.length > 160) throw new Error("Client name is required and must be 160 characters or fewer.");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw new Error("Enter an agreed project amount greater than zero and no more than ₹10 crore.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error("Enter a valid project deadline.");
  const parsed = new Date(dueDate + "T00:00:00.000Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dueDate) throw new Error("Enter a valid project deadline.");
  if (!scope || scope.length > MAX_SCOPE_LENGTH) throw new Error("Agreed scope is required and must be 10,000 characters or fewer.");
  const email = String(input.clientEmail || "").trim();
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error("Enter a valid client email address or leave it blank.");
  return { name, clientName, amount: Math.round(amount * 100) / 100, dueDate, scope, clientEmail: email };
}
