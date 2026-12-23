const MAX_TESTS = 3;
const MAX_OUTPUT = 8000;

export function validateAgentAcceptanceSuite(tests) {
  if (!Array.isArray(tests) || tests.length !== MAX_TESTS) return { valid:false, error:"Exactly three bounded acceptance tests are required." };
  for (let index=0; index<tests.length; index++) {
    const item=tests[index];
    if (!item || typeof item!=="object" || Array.isArray(item) ||
      typeof item.test!=="string" || !item.test.trim() || item.test.length>240 ||
      typeof item.input!=="string" || !item.input.trim() || item.input.length>1000 ||
      !Array.isArray(item.expected_contains) || item.expected_contains.length<1 || item.expected_contains.length>3 ||
      !item.expected_contains.every(value=>typeof value==="string" && value.trim() && value.length<=100) ||
      (item.forbidden_contains!==undefined && (!Array.isArray(item.forbidden_contains) || item.forbidden_contains.length>3 ||
        !item.forbidden_contains.every(value=>typeof value==="string" && value.trim() && value.length<=100)))) {
      return { valid:false, error:"Acceptance test "+(index+1)+" has an invalid or oversized input/expectation." };
    }
  }
  return { valid:true, tests:tests.map(item=>({test:item.test.trim(),input:item.input.trim(),expected_contains:item.expected_contains.map(v=>v.trim()),forbidden_contains:(item.forbidden_contains||[]).map(v=>v.trim())})) };
}

export function evaluateAgentAcceptanceOutput(output,testCase) {
  const validOutput=typeof output==="string";
  const oversized=validOutput && output.length>MAX_OUTPUT;
  const text=validOutput && !oversized?output:"";
  const normalized=text.toLowerCase();
  const matched=testCase.expected_contains.filter(value=>normalized.includes(value.toLowerCase()));
  const missing=testCase.expected_contains.filter(value=>!normalized.includes(value.toLowerCase()));
  const forbiddenFound=(testCase.forbidden_contains || []).filter(value=>normalized.includes(value.toLowerCase()));
  const issues=[];
  if(!validOutput)issues.push("output_invalid");
  else if(oversized)issues.push("output_too_large");
  else if(text.trim().length<100)issues.push("output_too_short");
  if(missing.length)issues.push("expected_content_missing");
  if(forbiddenFound.length)issues.push("forbidden_content_present");
  return {passed:issues.length===0,test:testCase.test,outputLength:validOutput?output.length:0,matchedExpected:matched,missingExpected:missing,forbiddenFound,issues};
}

export async function runAgentAcceptanceSuite({tests,execute,timeoutMs=45000}) {
  const suite=validateAgentAcceptanceSuite(tests);
  if(!suite.valid)throw new Error(suite.error);
  if(typeof execute!=="function")throw new Error("An agent execution adapter is required.");
  if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000)throw new Error("Certification timeout must be between 1,000 and 120,000 milliseconds.");
  const results=[];
  let timedOut=false;
  for(let index=0;index<suite.tests.length;index++){
    const testCase=suite.tests[index];
    if(timedOut){
      results.push({passed:false,test:testCase.test,outputLength:0,matchedExpected:[],missingExpected:testCase.expected_contains,forbiddenFound:[],issues:["not_run_after_timeout"]});
      continue;
    }
    let timer;
    try{
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Object.assign(new Error("Acceptance execution exceeded its time budget."),{code:"AGENT_CERTIFICATION_TIMEOUT"})),timeoutMs);
      });
      const execution=Promise.resolve().then(()=>execute(testCase.input,testCase));
      const result=await Promise.race([execution,timeout]);
      results.push(evaluateAgentAcceptanceOutput(result?.output,testCase));
    }catch(error){
      const isTimeout=error?.code==="AGENT_CERTIFICATION_TIMEOUT";
      timedOut=timedOut||isTimeout;
      results.push({passed:false,test:testCase.test,outputLength:0,matchedExpected:[],missingExpected:testCase.expected_contains,forbiddenFound:[],issues:[isTimeout?"execution_timeout":"execution_error"],error:String(error?.message||error).slice(0,240)});
    }finally{
      if(timer!==undefined)clearTimeout(timer);
    }
  }
  const passed=results.filter(item=>item.passed).length;
  const failed=results.length-passed;
  return {
    status:failed===0&&passed===MAX_TESTS?"passed":"failed",
    passed,failed,total:results.length,results,
    timedOut,
    timeoutMs,
    executionTimeoutSemantics:"The suite stops waiting and skips remaining scenarios after a timeout. This does not guarantee cancellation of an underlying model inference; adapters must enforce provider-side deadlines where supported.",
    structuralOnly:false,
    evaluation:"Deterministic substring assertions over bounded model outputs. Passing does not prove factual accuracy, generalization, security, or production readiness."
  };
}
