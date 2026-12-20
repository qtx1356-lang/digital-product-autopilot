const REPLY_RULES = [
  ["unsubscribe", /\\b(unsubscribe|stop emailing|remove me from (?:your )?(?:mailing )?list|do not contact me|don't contact me|no further emails|cease (?:email|contact))\\b/i],
  ["spam", /\\b(mark(?: this)? as spam|report(?: this)? as spam|this is spam|spam complaint)\\b/i],
  ["not_interested", /\\b(not interested|no thanks|decline|already hired|position filled|not available|please close this enquiry)\\b/i],
  ["objection", /\\b(too expensive|over budget|not in budget|we already have (?:an? )?(?:agency|provider|developer)|not the right time|maybe later|already working with)\\b/i],
  ["interested", /\\b(let us proceed|let's proceed|start the project|you are hired|we would like to hire|go ahead|we'd like to work with you|we want to proceed|please send (?:the )?(?:proposal|quote))\\b/i],
  ["question", /\\b(what is your|could you|can you|please share|send me|how much|when can|timeline|budget|portfolio|sample|deliverables|what would it cost)\\b/i],
  ["out_of_office", /\\b(out of office|automatic reply|auto-reply|autoreply|away from (?:the )?office|on leave until)\\b/i]
];

export function classifyBusinessLeadReply(subject = "", snippet = "") {
  const text = (String(subject || "") + " " + String(snippet || "")).slice(0, 4000);
  for (const [classification, pattern] of REPLY_RULES) {
    if (pattern.test(text)) return classification;
  }
  return "needs_review";
}

export function extractReplySender(value = "") {
  const from = String(value || "");
  const match = from.match(/<([^>]+)>/) || from.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i);
  return String(match?.[1] || match?.[0] || "").trim().toLowerCase();
}

export function isDeliveryFailure(from = "", subject = "", snippet = "") {
  const sender = String(from || "").toLowerCase();
  const text = (String(subject || "") + " " + String(snippet || "")).toLowerCase();
  return /(mailer-daemon|postmaster|mail delivery subsystem)/i.test(sender) &&
    /(delivery status notification|undeliver|delivery failure|address not found|mail delivery failed|returned mail)/i.test(text);
}

export function shouldSuppressBusinessEmail(classification) {
  return ["unsubscribe", "spam", "not_interested"].includes(String(classification || ""));
}
