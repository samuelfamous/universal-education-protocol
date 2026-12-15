import test from "node:test";
import assert from "node:assert/strict";
import {
  EXPERIENCE_PERSONAS,
  createUniversalExperienceOrchestrator,
} from "../../src/domain/index.mjs";

const TENANT = "tenant-a";
const INSTITUTION = "institution-a";
const context = Object.freeze({ tenant_id: TENANT, institution_id: INSTITUTION, actor_ref: "actor:educator-01" });

const stubSlices = {
  identityAndInstitutions: {},
  learningAndTeaching: {},
  assessmentAndRecords: {},
  safeguardingAndTransportation: {},
};

function boundPermit(ctx) {
  return {
    permitted: true,
    decision: "PERMIT",
    evidence_ref: "ev-1",
    actor: { actor_ref: ctx.actor_ref, tenant_id: ctx.tenant_id, institution_id: ctx.institution_id },
  };
}

function orchestratorWith(authorizeOperation) {
  return createUniversalExperienceOrchestrator({
    ...stubSlices,
    sharedServices: authorizeOperation ? { authorization: { authorizeOperation } } : null,
  });
}

test("authorization service failure exposes no protected navigation", async () => {
  const orchestrator = orchestratorWith(async () => {
    throw new Error("ECONNREFUSED: policy decision point unreachable");
  });
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.EDUCATOR });
  assert.equal(workspace.navigation.length, 0);
  assert.equal(workspace.authorization_status, "AUTHORIZATION_SERVICE_UNAVAILABLE");
  assert.ok(workspace.filtered_out_navigation.every((d) => d.reason === "AUTHORIZATION_SERVICE_UNAVAILABLE"));
});

test("missing authorization service denies every navigation item", async () => {
  const orchestrator = orchestratorWith(null);
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.INSTITUTION_ADMIN });
  assert.equal(workspace.navigation.length, 0);
  assert.equal(workspace.authorization_status, "AUTHORIZATION_SERVICE_UNAVAILABLE");
});

test("malformed or ambiguous decisions are treated as deny", async () => {
  const responses = [undefined, null, {}, { permitted: "true" }, { permitted: 1 }, { ...boundPermit(context), decision: "DENY" }];
  for (const response of responses) {
    const orchestrator = orchestratorWith(async () => response);
    const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.LEARNER });
    assert.equal(workspace.navigation.length, 0, `response ${JSON.stringify(response)} must not expose navigation`);
  }
});

test("permit not bound to the requested institution fails closed", async () => {
  const orchestrator = orchestratorWith(async () => ({
    ...boundPermit(context),
    actor: { actor_ref: context.actor_ref, tenant_id: TENANT, institution_id: "institution-other" },
  }));
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.EDUCATOR });
  assert.equal(workspace.navigation.length, 0);
  assert.equal(workspace.authorization_status, "INSTITUTIONAL_CONTEXT_UNRESOLVED");

  const crossTenant = orchestratorWith(async () => ({
    ...boundPermit(context),
    actor: { actor_ref: context.actor_ref, tenant_id: "tenant-other", institution_id: INSTITUTION },
  }));
  const ws2 = await crossTenant.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.EDUCATOR });
  assert.equal(ws2.navigation.length, 0);
});

test("unresolved institutional identity fails closed", async () => {
  const orchestrator = orchestratorWith(async () => {
    throw new Error('IDENTITY_VERIFICATION_FAILED: Unable to verify actor "actor:educator-01" in tenant "tenant-a".');
  });
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: EXPERIENCE_PERSONAS.EDUCATOR });
  assert.equal(workspace.navigation.length, 0);
  assert.equal(workspace.authorization_status, "INSTITUTIONAL_CONTEXT_UNRESOLVED");
});

test("missing institutional context is rejected before any authorization call", async () => {
  let calls = 0;
  const orchestrator = orchestratorWith(async ({ actor_context }) => {
    calls += 1;
    return boundPermit(actor_context);
  });
  for (const bad of [{ ...context, institution_id: "" }, { ...context, institution_id: undefined }, { ...context, tenant_id: "  " }]) {
    await assert.rejects(
      () => orchestrator.resolveUniversalExperienceWorkspace({ context: bad, persona: EXPERIENCE_PERSONAS.EDUCATOR }),
      /INVALID_EXPERIENCE_INPUT/
    );
    await assert.rejects(
      () => orchestrator.authorizeNavigationTarget({ context: bad, persona: EXPERIENCE_PERSONAS.EDUCATOR, navId: "teaching-sessions" }),
      /INVALID_EXPERIENCE_INPUT/
    );
  }
  assert.equal(calls, 0);
});

test("explicitly unauthenticated context is denied without consulting the service", async () => {
  let calls = 0;
  const orchestrator = orchestratorWith(async ({ actor_context }) => {
    calls += 1;
    return boundPermit(actor_context);
  });
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({
    context: { ...context, authenticated: false },
    persona: EXPERIENCE_PERSONAS.EDUCATOR,
  });
  assert.equal(workspace.navigation.length, 0);
  assert.equal(calls, 0);
});

test("direct navigation cannot bypass server-side authorization", async () => {
  const denied = new Set(["safeguarding.record_handover"]);
  const orchestrator = orchestratorWith(async ({ action, actor_context }) => {
    if (denied.has(action)) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action}`);
    return boundPermit(actor_context);
  });

  const hidden = await orchestrator.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId: "dismissal-handover" });
  assert.equal(hidden.permitted, false);

  const otherPersona = await orchestrator.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId: "institution-governance" });
  assert.equal(otherPersona.permitted, false);
  assert.equal(otherPersona.reason, "NAVIGATION_TARGET_NOT_IN_PERSONA_SCOPE");

  const unknown = await orchestrator.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId: "../admin" });
  assert.equal(unknown.permitted, false);

  const unknownPersona = await orchestrator.authorizeNavigationTarget({ context, persona: "SUPERUSER", navId: "teaching-sessions" });
  assert.equal(unknownPersona.permitted, false);

  const allowed = await orchestrator.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId: "teaching-sessions" });
  assert.equal(allowed.permitted, true);
  assert.equal(allowed.evidence_ref, "ev-1");

  const unavailable = orchestratorWith(async () => {
    throw new Error("timeout");
  });
  const direct = await unavailable.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId: "teaching-sessions" });
  assert.equal(direct.permitted, false);
  assert.equal(direct.reason, "AUTHORIZATION_SERVICE_UNAVAILABLE");
});

test("visible navigation matches what the server will authorize on direct access", async () => {
  const denied = new Set(["assessment.append_transcript", "safeguarding.raise_alert"]);
  const orchestrator = orchestratorWith(async ({ action, actor_context }) => {
    if (denied.has(action)) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action}`);
    return boundPermit(actor_context);
  });
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({ context, persona: "EDUCATOR" });
  const visible = new Set(workspace.navigation.map((n) => n.nav_id));
  for (const navId of [...visible, ...workspace.filtered_out_navigation.map((d) => d.nav_id)]) {
    const direct = await orchestrator.authorizeNavigationTarget({ context, persona: "EDUCATOR", navId });
    assert.equal(direct.permitted, visible.has(navId), `${navId} visibility must match server authority`);
  }
  assert.deepEqual([...visible].sort(), ["dismissal-handover", "teaching-sessions"]);
});

test("protected views fail closed with an access-denied error when authorization is unavailable", async () => {
  const orchestrator = orchestratorWith(async () => {
    throw new Error("policy store offline");
  });
  await assert.rejects(
    () => orchestrator.getUnifiedNotificationsAndTasks({ context, learnerRef: "learner:1" }),
    /UEP_EXPERIENCE_ACCESS_DENIED: AUTHORIZATION_SERVICE_UNAVAILABLE/
  );
  await assert.rejects(
    () => orchestrator.getRoleScopedExperienceView({ context: { ...context, actor_ref: "learner:1" }, persona: "LEARNER", learnerRef: "learner:1" }),
    /UEP_EXPERIENCE_ACCESS_DENIED: AUTHORIZATION_SERVICE_UNAVAILABLE/
  );
});
