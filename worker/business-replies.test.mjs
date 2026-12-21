import test from "node:test";
import assert from "node:assert/strict";
import { classifyBusinessLeadReply, extractReplySender, extractGmailMessageText, isDeliveryFailure, shouldSuppressBusinessEmail } from "./business-replies.js";

test("classifies explicit unsubscribe and spam before other reply intent", () => {
  assert.equal(classifyBusinessLeadReply("Re: website", "Please unsubscribe me; can you share pricing?"), "unsubscribe");
  assert.equal(classifyBusinessLeadReply("", "This is spam; please report this as spam."), "spam");
});

test("classifies interest, questions, objections and negative replies", () => {
  assert.equal(classifyBusinessLeadReply("", "We want to proceed with your proposal."), "interested");
  assert.equal(classifyBusinessLeadReply("", "How much would it cost and what is the timeline?"), "question");
  assert.equal(classifyBusinessLeadReply("", "This is too expensive for our budget."), "objection");
  assert.equal(classifyBusinessLeadReply("", "No thanks, already hired someone."), "not_interested");
});

test("does not treat out-of-office notices as client intent", () => {
  assert.equal(classifyBusinessLeadReply("Automatic reply", "I am out of office until Monday."), "out_of_office");
  assert.equal(classifyBusinessLeadReply("", "Thanks for your email."), "needs_review");
});

test("extracts sender addresses safely and identifies delivery failures", () => {
  assert.equal(extractReplySender('Example Person <PERSON@example.com>'), "person@example.com");
  assert.equal(extractReplySender("person@example.com"), "person@example.com");
  assert.equal(isDeliveryFailure("Mail Delivery Subsystem <mailer-daemon@gmail.com>", "Delivery Status Notification (Failure)", "Address not found"), true);
  assert.equal(isDeliveryFailure("person@example.com", "Delivery Status Notification", "address not found"), false);
});

test("suppresses explicit stop, spam and rejection categories", () => {
  for (const category of ["unsubscribe", "spam", "not_interested"]) assert.equal(shouldSuppressBusinessEmail(category), true);
  for (const category of ["interested", "question", "objection", "out_of_office", "needs_review"]) assert.equal(shouldSuppressBusinessEmail(category), false);
});

test("decodes Gmail base64url MIME body text and strips HTML", () => {
  const plain = Buffer.from("Please unsubscribe me from future emails.").toString("base64url");
  assert.match(extractGmailMessageText({ mimeType: "text/plain", body: { data: plain } }), /unsubscribe/i);
  const html = Buffer.from("<p>We want to proceed.</p><script>ignore()</script>").toString("base64url");
  assert.equal(extractGmailMessageText({ mimeType: "text/html", body: { data: html } }), "We want to proceed.");
});
