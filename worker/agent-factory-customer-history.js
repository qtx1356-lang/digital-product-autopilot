import { customerExecutionDiagnosticLabel } from "./agent-factory-customer-errors.js";

const safeCount = value => {
  const number=Number(value ?? 0);
  return Number.isSafeInteger(number) && number>=0 ? Math.min(4000,number) : 0;
};

export function buildCustomerSelfServiceHistory({rows=[]}={}) {
  return (Array.isArray(rows)?rows:[]).slice(0,50).map(row=>({
    status:["completed","failed","running"].includes(row?.status)?row.status:"unknown",
    input_chars:safeCount(row?.input_chars),
    created_at:typeof row?.created_at==="string" && row.created_at.length<=40 ? row.created_at : null,
    diagnostic:row?.status==="failed" ? customerExecutionDiagnosticLabel(row?.error_text) : null
  }));
}
