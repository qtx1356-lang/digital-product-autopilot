import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_FACTORY_BUILD_INFERENCE_BUDGET,
  reserveAgentFactoryBuildInferenceBudget,
  reserveAgentFactoryAuxiliaryInferenceBudget,
  reserveAgentFactoryCustomerExecutionBudget
} from "./agent-factory-inference-budget.js";

function createBudgetDb() {
  const reservations = [];
  return {
    reservations,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("WHERE reservation_key=?")) {
                return reservations.find(row => row.reservation_key === values[0]) || null;
              }
              if (sql.includes("SUM(reserved_calls)")) {
                const day = values[0];
                const rows = reservations.filter(row => row.budget_day === day && !row.agent_id.startsWith("customer:") && row.agent_id !== "system:public_demo");
                return {
                  calls: rows.reduce((sum, row) => sum + row.reserved_calls, 0),
                  output_tokens: rows.reduce((sum, row) => sum + row.reserved_output_tokens, 0)
                };
              }
              throw new Error("Unexpected first() query in budget test: " + sql);
            },
            async run() {
              if (!sql.startsWith("INSERT INTO af_inference_budget_reservations")) {
                throw new Error("Unexpected run() query in budget test: " + sql);
              }
              const [reservation_key, build_run_id, attempt_number, agent_id, budget_day, reserved_calls, reserved_output_tokens] = values;
              const used = reservations.filter(row => row.budget_day === budget_day && !row.agent_id.startsWith("customer:") && row.agent_id !== "system:public_demo");
              const callsUsed = used.reduce((sum, row) => sum + row.reserved_calls, 0);
              const tokensUsed = used.reduce((sum, row) => sum + row.reserved_output_tokens, 0);
              const maxCalls = values[9];
              const maxTokens = values[12];
              if (!reservations.some(row => row.reservation_key === reservation_key) &&
                  callsUsed + reserved_calls <= maxCalls && tokensUsed + reserved_output_tokens <= maxTokens) {
                reservations.push({ reservation_key, build_run_id, attempt_number, agent_id, budget_day, reserved_calls, reserved_output_tokens });
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };
}

const common = {
  buildRunId: "build-1",
  attemptNumber: 1,
  agentId: "agent-1",
  now: new Date("2026-12-31T12:00:00.000Z")
};

test("reserves the documented worst-case inference ceiling for one build attempt", async () => {
  const db = createBudgetDb();
  const result = await reserveAgentFactoryBuildInferenceBudget({
    db, ...common, reservationKey: "build-1:1"
  });
  assert.equal(result.reserved, true);
  assert.equal(result.reused, false);
  assert.equal(result.calls, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.callsPerBuildAttempt);
  assert.equal(result.outputTokens, AGENT_FACTORY_BUILD_INFERENCE_BUDGET.outputTokensPerBuildAttempt);
  assert.equal(db.reservations.length, 1);
  assert.equal(db.reservations[0].budget_day, "2026-12-31");
});

test("reservation is idempotent and does not charge a retry twice", async () => {
  const db = createBudgetDb();
  const first = await reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "build-1:1" });
  const second = await reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "build-1:1" });
  assert.equal(first.reserved, true);
  assert.equal(second.reserved, true);
  assert.equal(second.reused, true);
  assert.equal(db.reservations.length, 1);
});

test("concurrent reservations cannot exceed either daily ceiling", async () => {
  const db = createBudgetDb();
  const limits = {
    callsPerBuildAttempt: 13,
    outputTokensPerBuildAttempt: 13_800,
    maxCallsPerUtcDay: 13,
    maxOutputTokensPerUtcDay: 13_800
  };
  const results = await Promise.all([
    reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "build-1:1", limits }),
    reserveAgentFactoryBuildInferenceBudget({ db, ...common, buildRunId: "build-2", agentId: "agent-2", reservationKey: "build-2:1", limits })
  ]);
  assert.equal(results.filter(result => result.reserved).length, 1);
  assert.equal(results.filter(result => !result.reserved && result.reason === "daily_budget_exhausted").length, 1);
  assert.equal(db.reservations.length, 1);
  assert.equal(db.reservations.reduce((sum, row) => sum + row.reserved_calls, 0), 13);
  assert.equal(db.reservations.reduce((sum, row) => sum + row.reserved_output_tokens, 0), 13_800);
});

test("a second build attempt is charged as a new reservation", async () => {
  const db = createBudgetDb();
  await reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "build-1:1" });
  const second = await reserveAgentFactoryBuildInferenceBudget({
    db, ...common, attemptNumber: 2, reservationKey: "build-1:2"
  });
  assert.equal(second.reserved, true);
  assert.equal(db.reservations.length, 2);
});

test("rejects invalid attempts and malformed identifiers before touching D1", async () => {
  const db = createBudgetDb();
  await assert.rejects(
    () => reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "x", attemptNumber: 3 }),
    /between 1 and 2/
  );
  await assert.rejects(
    () => reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "", attemptNumber: 1 }),
    /reservation key is required/
  );
  assert.equal(db.reservations.length, 0);
});

test("uses UTC day boundaries and fails closed when one build exceeds its daily budget", async () => {
  const db = createBudgetDb();
  const result = await reserveAgentFactoryBuildInferenceBudget({
    db,
    ...common,
    now: new Date("2027-01-01T00:00:00.000Z"),
    reservationKey: "build-1:1",
    limits: { callsPerBuildAttempt: 14, outputTokensPerBuildAttempt: 13_800, maxCallsPerUtcDay: 13, maxOutputTokensPerUtcDay: 27_600 }
  });
  assert.equal(result.reserved, false);
  assert.equal(result.reason, "build_attempt_exceeds_daily_budget");
  assert.equal(result.budgetDay, "2027-01-01");
  assert.equal(db.reservations.length, 0);
});


test("research scoring and promotion drafts reserve from the shared daily budget", async () => {
  const db = createBudgetDb();
  const research = await reserveAgentFactoryAuxiliaryInferenceBudget({
    db, operationType: "research_score", operationId: "opportunity-1", now: common.now
  });
  const promotion = await reserveAgentFactoryAuxiliaryInferenceBudget({
    db, operationType: "promotion_draft", operationId: "draft-1", now: common.now
  });
  assert.equal(research.reserved, true);
  assert.equal(research.calls, 1);
  assert.equal(research.outputTokens, 350);
  assert.equal(promotion.reserved, true);
  assert.equal(promotion.calls, 1);
  assert.equal(promotion.outputTokens, 900);
  assert.equal(db.reservations.length, 2);
  assert.equal(db.reservations.reduce((sum, row) => sum + row.reserved_calls, 0), 2);
  assert.equal(db.reservations.reduce((sum, row) => sum + row.reserved_output_tokens, 0), 1250);
});

test("auxiliary reservations are idempotent within a UTC day", async () => {
  const db = createBudgetDb();
  const first = await reserveAgentFactoryAuxiliaryInferenceBudget({
    db, operationType: "research_score", operationId: "opportunity-1", now: common.now
  });
  const retry = await reserveAgentFactoryAuxiliaryInferenceBudget({
    db, operationType: "research_score", operationId: "opportunity-1", now: common.now
  });
  assert.equal(first.reserved, true);
  assert.equal(retry.reserved, true);
  assert.equal(retry.reused, true);
  assert.equal(db.reservations.length, 1);
});

test("auxiliary inference cannot exceed ceilings already consumed by agent builds", async () => {
  const db = createBudgetDb();
  await reserveAgentFactoryBuildInferenceBudget({ db, ...common, reservationKey: "build-1:1" });
  await reserveAgentFactoryBuildInferenceBudget({
    db, ...common, buildRunId: "build-2", agentId: "agent-2", reservationKey: "build-2:1"
  });
  const blocked = await reserveAgentFactoryAuxiliaryInferenceBudget({
    db, operationType: "promotion_draft", operationId: "draft-1", now: common.now
  });
  assert.equal(blocked.reserved, false);
  assert.equal(blocked.reason, "daily_budget_exhausted");
  assert.equal(db.reservations.length, 2);
});

test("auxiliary inference rejects unknown operation types and malformed IDs", async () => {
  const db = createBudgetDb();
  await assert.rejects(
    () => reserveAgentFactoryAuxiliaryInferenceBudget({ db, operationType: "unknown", operationId: "x" }),
    /Unsupported/
  );
  await assert.rejects(
    () => reserveAgentFactoryAuxiliaryInferenceBudget({ db, operationType: "research_score", operationId: "" }),
    /operation ID is required/
  );
  assert.equal(db.reservations.length, 0);
});


function createPublicDemoBudgetDb() {
  const reservations=[];
  return {
    reservations,
    prepare(sql) {
      return { bind(...values) { return {
        async first() {
          if (sql.includes("WHERE reservation_key=?")) return reservations.find(row=>row.reservation_key===values[0]) || null;
          if (sql.includes("SUM(reserved_calls)") && sql.includes("agent_id=?")) {
            const [day,bucket]=values;
            const rows=reservations.filter(row=>row.budget_day===day && row.agent_id===bucket);
            return {calls:rows.reduce((sum,row)=>sum+row.reserved_calls,0),output_tokens:rows.reduce((sum,row)=>sum+row.reserved_output_tokens,0)};
          }
          throw new Error("Unexpected public demo budget query: "+sql);
        },
        async run() {
          if (!sql.startsWith("INSERT INTO af_inference_budget_reservations")) throw new Error("Unexpected public demo budget write.");
          const [reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens]=values;
          const callsDay=values[7],callsBucket=values[8],maxCalls=values[9],tokensDay=values[10],tokensBucket=values[11],maxTokens=values[12];
          const rows=reservations.filter(row=>row.budget_day===callsDay && row.agent_id===callsBucket);
          const calls=rows.reduce((sum,row)=>sum+row.reserved_calls,0);
          const tokens=rows.reduce((sum,row)=>sum+row.reserved_output_tokens,0);
          if (!reservations.some(row=>row.reservation_key===reservation_key) && calls+reserved_calls<=maxCalls && tokens+reserved_output_tokens<=maxTokens) {
            reservations.push({reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens});
            return {meta:{changes:1}};
          }
          return {meta:{changes:0}};
        }
      }; } };
    }
  };
}

test("public demos use a separate bounded daily inference bucket", async () => {
  const {reserveAgentFactoryPublicDemoBudget}=await import("./agent-factory-inference-budget.js");
  const db=createPublicDemoBudgetDb();
  const limits={callsPerUtcDay:2,outputTokensPerUtcDay:1600};
  const first=await reserveAgentFactoryPublicDemoBudget({db,operationId:"demo-1",now:common.now,limits});
  const second=await reserveAgentFactoryPublicDemoBudget({db,operationId:"demo-2",now:common.now,limits});
  const blocked=await reserveAgentFactoryPublicDemoBudget({db,operationId:"demo-3",now:common.now,limits});
  assert.equal(first.reserved,true);
  assert.equal(second.reserved,true);
  assert.equal(blocked.reserved,false);
  assert.equal(blocked.reason,"public_demo_daily_budget_exhausted");
  assert.equal(db.reservations.length,2);
  assert.equal(db.reservations.reduce((sum,row)=>sum+row.reserved_calls,0),2);
  assert.equal(db.reservations.reduce((sum,row)=>sum+row.reserved_output_tokens,0),1600);
});

test("public demo reservation is idempotent and isolated from the build bucket", async () => {
  const {reserveAgentFactoryPublicDemoBudget}=await import("./agent-factory-inference-budget.js");
  const db=createPublicDemoBudgetDb();
  const first=await reserveAgentFactoryPublicDemoBudget({db,operationId:"same-demo",now:common.now});
  const retry=await reserveAgentFactoryPublicDemoBudget({db,operationId:"same-demo",now:common.now});
  assert.equal(first.reserved,true);
  assert.equal(retry.reserved,true);
  assert.equal(retry.reused,true);
  assert.equal(db.reservations.length,1);
  assert.equal(db.reservations[0].agent_id,"system:public_demo");
});


function createCustomerBudgetDb() {
  const reservations=[];
  return {
    reservations,
    prepare(sql) {
      return { bind(...values) { return {
        async first() {
          if (sql.includes("WHERE reservation_key=?")) return reservations.find(row=>row.reservation_key===values[0]) || null;
          if (sql.includes("SUM(reserved_calls)") && sql.includes("agent_id=?")) {
            const [day,bucket]=values;
            const rows=reservations.filter(row=>row.budget_day===day && row.agent_id===bucket);
            return {calls:rows.reduce((sum,row)=>sum+row.reserved_calls,0),output_tokens:rows.reduce((sum,row)=>sum+row.reserved_output_tokens,0)};
          }
          throw new Error("Unexpected customer budget query: "+sql);
        },
        async run() {
          if (!sql.startsWith("INSERT INTO af_inference_budget_reservations")) throw new Error("Unexpected customer budget write.");
          const [reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens]=values;
          const globalRows=reservations.filter(row=>row.budget_day===budget_day && row.agent_id.startsWith("customer:"));
          const credentialRows=reservations.filter(row=>row.budget_day===budget_day && row.agent_id===agent_id);
          const globalCalls=globalRows.reduce((sum,row)=>sum+row.reserved_calls,0);
          const globalTokens=globalRows.reduce((sum,row)=>sum+row.reserved_output_tokens,0);
          const credentialCalls=credentialRows.reduce((sum,row)=>sum+row.reserved_calls,0);
          const credentialTokens=credentialRows.reduce((sum,row)=>sum+row.reserved_output_tokens,0);
          const maxGlobalCalls=values[8],maxGlobalTokens=values[11],maxCredentialCalls=values[14],maxCredentialTokens=values[18];
          if (!reservations.some(row=>row.reservation_key===reservation_key) &&
              globalCalls+reserved_calls<=maxGlobalCalls && globalTokens+reserved_output_tokens<=maxGlobalTokens &&
              credentialCalls+reserved_calls<=maxCredentialCalls && credentialTokens+reserved_output_tokens<=maxCredentialTokens) {
            reservations.push({reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens});
            return {meta:{changes:1}};
          }
          return {meta:{changes:0}};
        }
      }; } };
    }
  };
}

test("customer portable inference has isolated per-credential and aggregate daily ceilings", async () => {
  const db=createCustomerBudgetDb();
  const limits={callsPerCredentialPerUtcDay:2,outputTokensPerCredentialPerUtcDay:2400,callsPerUtcDay:3,outputTokensPerUtcDay:3600,outputTokensPerExecution:1200};
  const first=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-a",operationId:"run-1",now:common.now,limits});
  const second=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-a",operationId:"run-2",now:common.now,limits});
  const perCredentialBlocked=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-a",operationId:"run-3",now:common.now,limits});
  const otherCredential=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-b",operationId:"run-4",now:common.now,limits});
  const globalBlocked=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-c",operationId:"run-5",now:common.now,limits});
  assert.equal(first.reserved,true);
  assert.equal(second.reserved,true);
  assert.equal(perCredentialBlocked.reserved,false);
  assert.equal(otherCredential.reserved,true);
  assert.equal(globalBlocked.reserved,false);
  assert.equal(db.reservations.length,3);
  assert.equal(db.reservations.reduce((sum,row)=>sum+row.reserved_output_tokens,0),3600);
});

test("customer inference reservations are idempotent and isolated from internal and demo buckets", async () => {
  const db=createCustomerBudgetDb();
  const first=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-a",operationId:"same-run",now:common.now});
  const retry=await reserveAgentFactoryCustomerExecutionBudget({db,credentialId:"cred-a",operationId:"same-run",now:common.now});
  assert.equal(first.reserved,true);
  assert.equal(retry.reserved,true);
  assert.equal(retry.reused,true);
  assert.equal(db.reservations.length,1);
  assert.equal(db.reservations[0].agent_id,"customer:cred-a");
});

test("internal build budget is isolated from customer and public demo reservations", async () => {
  const db=createBudgetDb();
  db.reservations.push(
    {reservation_key:"demo",build_run_id:"demo",attempt_number:1,agent_id:"system:public_demo",budget_day:"2026-12-31",reserved_calls:12,reserved_output_tokens:9600},
    {reservation_key:"customer",build_run_id:"customer",attempt_number:1,agent_id:"customer:credential-1",budget_day:"2026-12-31",reserved_calls:200,reserved_output_tokens:240000}
  );
  const result=await reserveAgentFactoryBuildInferenceBudget({db,...common,reservationKey:"internal-build:1"});
  assert.equal(result.reserved,true);
  assert.equal(db.reservations.filter(row=>row.agent_id==="agent-1").length,1);
});
