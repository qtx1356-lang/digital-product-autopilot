const SUCCESS = /\\b(thank you|message (?:has been )?sent|successfully submitted|we (?:have )?received your (?:message|enquiry|inquiry)|your (?:message|enquiry|inquiry) (?:has been )?received)\\b/i;
const FAILURE = /\\b(captcha|recaptcha|hcaptcha|verify you are human|robot check|validation error|invalid (?:email|field|input)|required field|could not send|failed to send|submission failed|please correct)\\b/i;

/**
 * Conservatively classifies an already-received HTTP response.
 * This function performs no network request and never treats a bare 2xx
 * response as proof that a website accepted a contact message.
 */
export function classifyContactFormResponse({ status, bodyText = "", finalUrl, expectedOrigin, networkError = false }) {
  const code = Number(status);
  const body = String(bodyText).slice(0, 12000);
  if (networkError || !Number.isInteger(code) || code < 100 || code > 599) {
    return { status: "uncertain", reason: "No reliable HTTP response was received." };
  }
  if (finalUrl && expectedOrigin) {
    try {
      if (new URL(finalUrl).origin !== new URL(expectedOrigin).origin) {
        return { status: "uncertain", reason: "The response redirected outside the verified website origin." };
      }
    } catch {
      return { status: "uncertain", reason: "The final response URL could not be verified." };
    }
  }
  if (code === 408 || code === 425 || code === 429 || code >= 500) {
    return { status: "uncertain", reason: "The server response does not establish whether the message was processed." };
  }
  if (code >= 400) {
    return { status: "rejected", reason: "The website returned an HTTP rejection (" + code + ")." };
  }
  if (code >= 300) {
    return { status: "uncertain", reason: "A redirect response does not prove that the contact message was accepted." };
  }
  const success = SUCCESS.test(body);
  const failure = FAILURE.test(body);
  if (success && !failure) {
    return { status: "submitted", reason: "The response contains an explicit message-received confirmation." };
  }
  if (failure) {
    return { status: "rejected", reason: "The response indicates a validation, CAPTCHA, or submission failure." };
  }
  return { status: "uncertain", reason: "The website returned a success-class HTTP status without an explicit message-received confirmation." };
}
