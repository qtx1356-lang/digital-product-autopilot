export function normalizeCustomerExecutionFailure() {
  // Provider, model, sandbox and storage errors can contain sensitive request
  // metadata. Never echo raw exception messages to customer-facing responses
  // or persist them in the customer execution history.
  return {
    code: "execution_failed",
    message: "Agent execution failed. No completed result was returned. If needed, retry with a new Idempotency-Key."
  };
}
