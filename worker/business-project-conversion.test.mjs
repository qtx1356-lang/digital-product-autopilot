import test from "node:test";
import assert from "node:assert/strict";
import { validateBusinessProjectConversion } from "./business-project-conversion.js";

const valid = { approved:true, name:"Website and AEO improvement", clientName:"Example Business", amount:15000, dueDate:"2027-01-15", scope:"Build the agreed five-page website, improve technical SEO and add structured answer-ready FAQs.", clientEmail:"owner@example.com" };

test("accepts a complete owner-approved project brief", () => {
  assert.deepEqual(validateBusinessProjectConversion(valid), {
    name:"Website and AEO improvement", clientName:"Example Business", amount:15000, dueDate:"2027-01-15",
    scope:"Build the agreed five-page website, improve technical SEO and add structured answer-ready FAQs.", clientEmail:"owner@example.com"
  });
});
test("requires explicit owner approval", () => assert.throws(() => validateBusinessProjectConversion({...valid,approved:false}), /approval/));
test("rejects missing or invalid agreed price", () => {
  assert.throws(() => validateBusinessProjectConversion({...valid,amount:0}), /amount/);
  assert.throws(() => validateBusinessProjectConversion({...valid,amount:"NaN"}), /amount/);
});
test("rejects impossible dates and missing scope", () => {
  assert.throws(() => validateBusinessProjectConversion({...valid,dueDate:"2027-02-30"}), /deadline/);
  assert.throws(() => validateBusinessProjectConversion({...valid,scope:"  "}), /scope/);
});
test("rejects invalid client email but allows it to be blank", () => {
  assert.throws(() => validateBusinessProjectConversion({...valid,clientEmail:"not-an-email"}), /email/);
  assert.equal(validateBusinessProjectConversion({...valid,clientEmail:""}).clientEmail,"");
});
