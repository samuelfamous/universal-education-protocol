import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import * as sqliteMigrationRunner from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqlitePolicyInformationProviders } from "../../src/authorization/sqlite-policy-information-point.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveTrustedAuthorizationContext,
  TRUSTED_CONTEXT_STATUS,
  TRUSTED_CONTEXT_FAILURE
} from "../../src/authorization/trusted-context.mjs";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME
} from "../../src/authorization/policy-decision-point.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS
} from "../../src/authorization/policy-enforcement-point.mjs";

const request = {
  decision_request_id: "integration-request-001",
  actor_ref: "forged-client-actor",
  actor_type: "person",
  action: "learner.record.read",
  resource_ref: "resource-001",
  tenant_context: "tenant-001",
  institution_context: "institution-001",
  purpose: "instruction",
  request_time: "2026-11-19T16:00:00.000Z",
  enforcement_context: "pep-001",
  evidence_references: []
};

const now = () => new Date("2026-11-19T16:00:00.000Z");

const testPolicyAuthorityResolver = {
  async resolve({ trustedContext: ctx }) {
    const res = ctx.resource;
    const isPlatform = res.record_scope === "platform_system_scoped" || Boolean(res.platform_system_scope);
    return {
      status: "RESOLVED",
      resolved: true,
      authorization_granted: false,
      policy_set_ref: "policy-set-001",
      policy_key: "default-policy-key",
      policy_version_ref: "policy-version-001",
      policy_version: "policy-set-v1",
      policy_content_digest: "sha256:" + "b".repeat(64),
      policy_references: ["policy-001"],
      approval_refs: ["approval-001"],
      publication_event_ref: "pub-event-001",
      publication_history_revision: "pub-rev-001",
      governance_policy_ref: "gov-policy-001",
      governance_policy_version: "gov-v1",
      policy_document: { rules: [] },
      scope: {
        tenantId: ctx.tenant.tenant_id,
        scopeType: isPlatform ? "platform_system" : "institution",
        institutionId: isPlatform ? null : res.record_owner_institution_id,
        platformSystemScope: isPlatform ? res.platform_system_scope : null
      }
    };
  }
};

async function verifyTestPolicyAuthorityCurrent({ policyAuthority }) {
  return {
    verified: true,
    current: true,
    ...structuredClone(policyAuthority)
  };
}


function trustedProviders(overrides = {}) {
  return {
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      actor_type: "person"
    }),
    resolveTenantContext: async () => ({
      verified: true,
      active: true,
      tenant_id: "tenant-001"
    }),
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      membership_ref: "membership-001"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_owner_institution_id: "institution-002"
    }),
    ...overrides
  };
}

function policyProviders(overrides = {}) {
  function evidence(value, sourceRef) {
    return {
      verified: true,
      source_ref: sourceRef,
      observed_at: "2026-11-19T15:59:00.000Z",
      valid_from: "2026-11-19T15:00:00.000Z",
      valid_until: "2026-11-19T17:00:00.000Z",
      value
    };
  }

  return {
    permissions: async () => evidence(
      [{ permission: "learner.record.read" }],
      "permission-source-001"
    ),
    relationships: async () => evidence(
      [{ relationship: "teacher_of", subject_ref: "learner-001" }],
      "relationship-source-001"
    ),
    restrictions: async () => evidence([], "restriction-source-001"),
    delegations: async () => evidence([], "delegation-source-001"),
    policyMetadata: async () => evidence({
      policy_version: "policy-set-v1",
      policy_references: ["policy-001"]
    }, "policy-source-001"),
    ...overrides
  };
}

const policyResult = {
  reason_code: "explicit_policy_permit",
  policy_references: ["policy-001"],
  policy_version: "policy-set-v1",
  evidence_references: ["permission-source-001"],
  enforcement_point_ref: "pep-001",
  validity: {
    valid_from: "2026-11-19T15:00:00.000Z",
    valid_until: "2026-11-19T17:00:00.000Z"
  },
  obligations: []
};

async function resolveContext(input = request, overrides = {}) {
  return resolveTrustedAuthorizationContext(
    input,
    trustedProviders(overrides)
  );
}

test("trusted context through PIP, PDP and PEP executes only the explicitly permitted operation", async () => {
  const trusted = await resolveContext();

  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(trusted.actor.actor_ref, "authenticated-actor");
  assert.notEqual(trusted.actor.actor_ref, request.actor_ref);

  let evaluatorContext;
  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: policyProviders(),
    policyEvaluator: async (context) => {
      evaluatorContext = context;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      };
    },
    idFactory: () => "integration-decision-001",
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.equal(evaluatorContext.requesting_institution_id, "institution-001");
  assert.equal(evaluatorContext.resource_owner_institution_id, "institution-002");
  assert.equal(decision.decision_evidence.actor_ref, "authenticated-actor");
  assert.deepEqual(decision.decision_evidence.resource_scope, {
    type: "institution_scoped",
    requesting_institution_id: "institution-001",
    resource_owner_institution_id: "institution-002"
  });
  assert.deepEqual(decision.decision_evidence.principal, { type: "person" });

  const operationContext = {
    actor_ref: trusted.actor.actor_ref,
    action: request.action,
    resource_ref: trusted.resource.resource_ref,
    tenant_id: trusted.tenant.tenant_id,
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: trusted.institutional_membership.institution_id,
      resource_owner_institution_id: trusted.resource.record_owner_institution_id
    },
    principal: { type: "person" }
  };

  let executions = 0;
  const enforcement = await enforceAuthorizationDecision({
    decision,
    operationContext,
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
    now,
    executeOperation: async (context) => {
      executions += 1;
      assert.equal(context.actor_ref, "authenticated-actor");
      assert.deepEqual(context.resource_scope, {
        type: "institution_scoped",
        requesting_institution_id: "institution-001",
        resource_owner_institution_id: "institution-002"
      });
      assert.deepEqual(context.principal, { type: "person" });
      return { operation_id: "integration-operation-001" };
    }
  });

  assert.equal(enforcement.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(enforcement.executed, true);
  assert.equal(executions, 1);
});

test("cross-tenant resource ownership prevents policy evaluation", async () => {
  const trusted = await resolveContext(request, {
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-999",
      record_owner_institution_id: "institution-002"
    })
  });

  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(trusted.reason, TRUSTED_CONTEXT_FAILURE.TENANT_BOUNDARY_MISMATCH);

  let evaluatorCalls = 0;
  if (trusted.status === TRUSTED_CONTEXT_STATUS.RESOLVED) {
    await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: policyProviders(),
      policyEvaluator: async () => {
        evaluatorCalls += 1;
        return { outcome: AUTHORIZATION_OUTCOME.PERMIT, ...policyResult };
      },
      now
    });
  }

  assert.equal(evaluatorCalls, 0);
});

test("an inactive membership at one institution does not invalidate an independent active membership", async () => {
  const institutionARequest = {
    ...request,
    institution_context: "institution-A"
  };
  const institutionBRequest = {
    ...request,
    institution_context: "institution-B"
  };

  const membershipProvider = async (input) => ({
    verified: true,
    active: input.institution_context !== "institution-A",
    actor_ref: "authenticated-actor",
    tenant_id: "tenant-001",
    institution_id: input.institution_context,
    membership_ref: "membership-" + input.institution_context
  });

  const institutionA = await resolveContext(institutionARequest, {
    resolveInstitutionMembership: async () => membershipProvider(institutionARequest)
  });

  const institutionB = await resolveContext(institutionBRequest, {
    resolveInstitutionMembership: async () => membershipProvider(institutionBRequest)
  });

  assert.equal(institutionA.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(institutionA.reason, TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_INACTIVE);
  assert.equal(institutionB.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(institutionB.institutional_membership.institution_id, "institution-B");
});

test("expired policy information prevents PDP permission", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  const expiredProviders = policyProviders({
    permissions: async () => ({
      verified: true,
      source_ref: "permission-source-expired",
      observed_at: "2026-11-19T14:00:00.000Z",
      valid_from: "2026-11-19T13:00:00.000Z",
      valid_until: "2026-11-19T15:00:00.000Z",
      value: [{ permission: "learner.record.read" }]
    })
  });

  let evaluatorCalls = 0;
  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: expiredProviders,
    policyEvaluator: async () => {
      evaluatorCalls += 1;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      };
    },
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(evaluatorCalls, 0);
});


test("persisted deny restriction overrides evaluator PERMIT and prevents PEP execution", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  const providersWithDeny = policyProviders({
    restrictions: async () => ({
      verified: true,
      source_ref: "restriction-source-deny",
      observed_at: "2026-11-19T15:50:00.000Z",
      valid_from: "2026-11-19T00:00:00.000Z",
      valid_until: "2026-11-20T00:00:00.000Z",
      value: [
        {
          restriction_ref: "restr-deny-001",
          effect: "deny",
          restriction_key: "safeguard_freeze",
          reason: "Active restriction blocks access"
        }
      ]
    })
  });

  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: providersWithDeny,
    policyEvaluator: async () => ({
      outcome: AUTHORIZATION_OUTCOME.PERMIT,
      ...structuredClone(policyResult)
    }),
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.DENY);
  assert.equal(decision.reason, "restriction_deny:safeguard_freeze");
  assert.equal(decision.decision_evidence.outcome, AUTHORIZATION_OUTCOME.DENY);

  let executed = false;
  const enforcement = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      actor_ref: trusted.actor.actor_ref,
      action: request.action,
      resource_ref: request.resource_ref,
      tenant_id: trusted.tenant.tenant_id,
      resource_scope: {
        type: "institution_scoped",
        requesting_institution_id: trusted.institutional_membership.institution_id,
        resource_owner_institution_id: trusted.resource.record_owner_institution_id
      },
      principal: { type: "person" }
    },
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
    executeOperation: async () => {
      executed = true;
      return { ok: true };
    },
    now
  });

  assert.equal(executed, false);
  assert.notEqual(enforcement.status, ENFORCEMENT_STATUS.EXECUTED);
});

test("persisted obligation propagates into decision evidence and is verified at PEP before execution", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  const providersWithObligation = policyProviders({
    restrictions: async () => ({
      verified: true,
      source_ref: "restriction-source-obligation",
      observed_at: "2026-11-19T15:50:00.000Z",
      valid_from: "2026-11-19T00:00:00.000Z",
      valid_until: "2026-11-20T00:00:00.000Z",
      value: [
        {
          restriction_ref: "restr-obl-001",
          effect: "obligation",
          restriction_key: "audit_logging_required",
          obligation: {
            obligation_key: "audit_logging_required",
            mode: "synchronous_receipt"
          },
          authority_ref: "auth-001",
          provenance_ref: "prov-001",
          reason: "Must log access before execution"
        }
      ]
    })
  });

  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: providersWithObligation,
    policyEvaluator: async () => ({
      outcome: AUTHORIZATION_OUTCOME.PERMIT,
      ...structuredClone(policyResult)
    }),
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.ok(Array.isArray(decision.decision_evidence.obligations));
  assert.equal(decision.decision_evidence.obligations.length, 1);
  assert.equal(
    decision.decision_evidence.obligations[0].obligation_key,
    "audit_logging_required"
  );

  let executedWhenUnsatisfied = false;
  const failedEnforcement = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      actor_ref: trusted.actor.actor_ref,
      action: request.action,
      resource_ref: request.resource_ref,
      tenant_id: trusted.tenant.tenant_id,
      resource_scope: {
        type: "institution_scoped",
        requesting_institution_id: trusted.institutional_membership.institution_id,
        resource_owner_institution_id: trusted.resource.record_owner_institution_id
      },
      principal: { type: "person" }
    },
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
    verifyObligations: async () => ({ satisfied: false, verified: false }),
    executeOperation: async () => {
      executedWhenUnsatisfied = true;
      return { ok: true };
    },
    now
  });

  assert.equal(executedWhenUnsatisfied, false);
  assert.equal(failedEnforcement.status, ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED);

  let executedWhenSatisfied = false;
  let observedObligations = [];
  const permittedEnforcement = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      actor_ref: trusted.actor.actor_ref,
      action: request.action,
      resource_ref: request.resource_ref,
      tenant_id: trusted.tenant.tenant_id,
      resource_scope: {
        type: "institution_scoped",
        requesting_institution_id: trusted.institutional_membership.institution_id,
        resource_owner_institution_id: trusted.resource.record_owner_institution_id
      },
      principal: { type: "person" }
    },
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
    verifyObligations: async ({ obligations }) => {
      observedObligations = obligations;
      return { satisfied: true, verified: true };
    },
    executeOperation: async () => {
      executedWhenSatisfied = true;
      return { ok: true };
    },
    now
  });

  assert.equal(observedObligations.length, 1);
  assert.equal(executedWhenSatisfied, true);
  assert.equal(permittedEnforcement.status, ENFORCEMENT_STATUS.EXECUTED);
});


test("real SQLite PIP authorization_restrictions flows through PDP and controls PEP execution for deny and obligation", async () => {
  const applyMigrations =
    sqliteMigrationRunner.runSqliteMigrations ??
    sqliteMigrationRunner.applyMigrations ??
    sqliteMigrationRunner.runMigrations ??
    sqliteMigrationRunner.migrateSqliteDatabase ??
    sqliteMigrationRunner.default;

  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    applyMigrations(db, SQLITE_MIGRATIONS);

    const ts = "2026-11-19T15:00:00.000Z";
    db.prepare(
      "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "Tenant 001", "active", ts, ts);

    db.prepare(
      "INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("authenticated-actor", "person", "active", ts, ts);

    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("institution-001", "Institution 001", "active", ts, ts);
    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("institution-002", "Institution 002", "active", ts, ts);
    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "institution-001", "active", ts, ts);

    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "institution-002", "active", ts, ts);

    const insertRestriction = db.prepare(`
      INSERT INTO authorization_restrictions (
        restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        subject_actor_ref, resource_type, resource_ref, action, effect,
        restriction_key, obligation_json, status, valid_from, valid_until,
        authority_ref, provenance_ref, reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const trusted = await resolveContext();
    assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

    const sqlitePip = createSqlitePolicyInformationProviders(db, { now });

    // Case 1: Persisted deny row in SQLite overrides evaluator PERMIT and prevents execution
    insertRestriction.run(
      "sqlite-restr-deny-001",
      "tenant-001",
      "institution",
      "institution-002",
      null,
      "authenticated-actor",
      "institutional_record",
      "resource-001",
      "learner.record.read",
      "deny",
      "sqlite_record_lock",
      null,
      "active",
      "2026-11-19T00:00:00.000Z",
      "2026-11-20T00:00:00.000Z",
      "auth-sqlite-001",
      "prov-sqlite-001",
      "Persisted SQLite deny blocks read",
      ts,
      ts
    );

    const denyDecision = await evaluateAuthorizationDecision({
      policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: sqlitePip,
      policyEvaluator: async () => ({
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      }),
      now
    });

    assert.equal(denyDecision.outcome, AUTHORIZATION_OUTCOME.DENY);
    assert.equal(denyDecision.reason, "restriction_deny:sqlite_record_lock");

    let executedOnDeny = false;
    const denyEnforcement = await enforceAuthorizationDecision({
      decision: denyDecision,
      operationContext: {
        actor_ref: trusted.actor.actor_ref,
        action: request.action,
        resource_ref: request.resource_ref,
        tenant_id: trusted.tenant.tenant_id,
        resource_scope: {
          type: "institution_scoped",
          requesting_institution_id: trusted.institutional_membership.institution_id,
          resource_owner_institution_id: trusted.resource.record_owner_institution_id
        },
        principal: { type: "person" }
      },
      verifyAuthenticity: async () => true,
      checkRevocation: async () => ({ verified: true, revoked: false }),
      verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
      executeOperation: async () => {
        executedOnDeny = true;
        return { ok: true };
      },
      now
    });

    assert.equal(executedOnDeny, false);
    assert.notEqual(denyEnforcement.status, ENFORCEMENT_STATUS.EXECUTED);

    // Replace deny row with persisted obligation row in SQLite
    db.prepare("DELETE FROM authorization_restrictions WHERE restriction_ref = ?").run(
      "sqlite-restr-deny-001"
    );

    insertRestriction.run(
      "sqlite-restr-obl-001",
      "tenant-001",
      "institution",
      "institution-002",
      null,
      "authenticated-actor",
      "institutional_record",
      "resource-001",
      "learner.record.read",
      "obligation",
      "sqlite_ack_required",
      JSON.stringify({ obligation_key: "sqlite_ack_required", required: true }),
      "active",
      "2026-11-19T00:00:00.000Z",
      "2026-11-20T00:00:00.000Z",
      "auth-sqlite-002",
      "prov-sqlite-002",
      "Persisted SQLite obligation requires verification",
      ts,
      ts
    );

    const oblDecision = await evaluateAuthorizationDecision({
      policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: sqlitePip,
      policyEvaluator: async () => ({
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      }),
      now
    });

    assert.equal(oblDecision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
    assert.equal(oblDecision.decision_evidence.obligations.length, 1);
    assert.equal(
      oblDecision.decision_evidence.obligations[0].obligation_key,
      "sqlite_ack_required"
    );

    let executedBeforeVerified = false;
    const blockedOblEnforcement = await enforceAuthorizationDecision({
      decision: oblDecision,
      operationContext: {
        actor_ref: trusted.actor.actor_ref,
        action: request.action,
        resource_ref: request.resource_ref,
        tenant_id: trusted.tenant.tenant_id,
        resource_scope: {
          type: "institution_scoped",
          requesting_institution_id: trusted.institutional_membership.institution_id,
          resource_owner_institution_id: trusted.resource.record_owner_institution_id
        },
        principal: { type: "person" }
      },
      verifyAuthenticity: async () => true,
      checkRevocation: async () => ({ verified: true, revoked: false }),
      verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
      verifyObligations: async () => ({ satisfied: false, verified: false }),
      executeOperation: async () => {
        executedBeforeVerified = true;
        return { ok: true };
      },
      now
    });

    assert.equal(executedBeforeVerified, false);
    assert.equal(blockedOblEnforcement.status, ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED);

    let executedAfterVerified = false;
    const allowedOblEnforcement = await enforceAuthorizationDecision({
      decision: oblDecision,
      operationContext: {
        actor_ref: trusted.actor.actor_ref,
        action: request.action,
        resource_ref: request.resource_ref,
        tenant_id: trusted.tenant.tenant_id,
        resource_scope: {
          type: "institution_scoped",
          requesting_institution_id: trusted.institutional_membership.institution_id,
          resource_owner_institution_id: trusted.resource.record_owner_institution_id
        },
        principal: { type: "person" }
      },
      verifyAuthenticity: async () => true,
      checkRevocation: async () => ({ verified: true, revoked: false }),
      verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
      verifyObligations: async () => ({ satisfied: true, verified: true }),
      executeOperation: async () => {
        executedAfterVerified = true;
        return { ok: true };
      },
      now
    });

    assert.equal(executedAfterVerified, true);
    assert.equal(allowedOblEnforcement.status, ENFORCEMENT_STATUS.EXECUTED);
  } finally {
    db.close();
  }
});


test("malformed, stale, or unverified restriction evidence produces INDETERMINATE and fails closed", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  const scenarios = [
    {
      name: "unverified restriction evidence",
      restrictionsProvider: async () => ({
        verified: false,
        source_ref: "restriction-source-unverified",
        observed_at: "2026-11-19T15:50:00.000Z",
        valid_from: "2026-11-19T00:00:00.000Z",
        valid_until: "2026-11-20T00:00:00.000Z",
        value: [{ restriction_ref: "restr-u-1", effect: "deny", restriction_key: "freeze" }]
      })
    },
    {
      name: "stale/expired restriction evidence",
      restrictionsProvider: async () => ({
        verified: true,
        source_ref: "restriction-source-stale",
        observed_at: "2026-11-19T14:00:00.000Z",
        valid_from: "2026-11-19T13:00:00.000Z",
        valid_until: "2026-11-19T15:00:00.000Z",
        value: [{ restriction_ref: "restr-s-1", effect: "deny", restriction_key: "stale_freeze" }]
      })
    },
    {
      name: "malformed restriction entry (invalid effect)",
      restrictionsProvider: async () => ({
        verified: true,
        source_ref: "restriction-source-malformed",
        observed_at: "2026-11-19T15:50:00.000Z",
        valid_from: "2026-11-19T00:00:00.000Z",
        valid_until: "2026-11-20T00:00:00.000Z",
        value: [{ restriction_ref: "restr-m-1", effect: "unknown_effect", restriction_key: "bad" }]
      })
    }
  ];

  for (const scenario of scenarios) {
    let evaluatorCalls = 0;
    const decision = await evaluateAuthorizationDecision({
      policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: policyProviders({
        restrictions: scenario.restrictionsProvider
      }),
      policyEvaluator: async () => {
        evaluatorCalls += 1;
        return {
          outcome: AUTHORIZATION_OUTCOME.PERMIT,
          ...structuredClone(policyResult)
        };
      },
      now
    });

    assert.equal(
      decision.outcome,
      AUTHORIZATION_OUTCOME.INDETERMINATE,
      `Expected INDETERMINATE for ${scenario.name}`
    );
    assert.equal(evaluatorCalls, 0, `Evaluator should not run for ${scenario.name}`);
  }
});

test("cross-institution and cross-tenant restrictions in SQLite do not leak into target decision", async () => {
  const applyMigrations =
    sqliteMigrationRunner.runSqliteMigrations ??
    sqliteMigrationRunner.applyMigrations ??
    sqliteMigrationRunner.runMigrations ??
    sqliteMigrationRunner.migrateSqliteDatabase ??
    sqliteMigrationRunner.default;

  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    applyMigrations(db, SQLITE_MIGRATIONS);

    const ts = "2026-11-19T15:00:00.000Z";
    db.prepare(
      "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "Tenant 001", "active", ts, ts);
    db.prepare(
      "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-002", "Tenant 002", "active", ts, ts);

    db.prepare(
      "INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("authenticated-actor", "person", "active", ts, ts);

    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("institution-001", "Institution 001", "active", ts, ts);
    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("institution-002", "Institution 002", "active", ts, ts);
    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("institution-other", "Institution Other", "active", ts, ts);

    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "institution-001", "active", ts, ts);
    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "institution-002", "active", ts, ts);
    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-001", "institution-other", "active", ts, ts);
    db.prepare(
      "INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run("tenant-002", "institution-002", "active", ts, ts);

    const insertRestriction = db.prepare(`
      INSERT INTO authorization_restrictions (
        restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        subject_actor_ref, resource_type, resource_ref, action, effect,
        restriction_key, obligation_json, status, valid_from, valid_until,
        authority_ref, provenance_ref, reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Deny restriction in a different institution within tenant-001
    insertRestriction.run(
      "iso-restr-inst-other",
      "tenant-001",
      "institution",
      "institution-other",
      null,
      "authenticated-actor",
      "institutional_record",
      "resource-001",
      "learner.record.read",
      "deny",
      "other_inst_deny",
      null,
      "active",
      "2026-11-19T00:00:00.000Z",
      "2026-11-20T00:00:00.000Z",
      "auth-iso-1",
      "prov-iso-1",
      "Cross-institution deny should not apply",
      ts,
      ts
    );

    // Deny restriction in a different tenant (tenant-002)
    insertRestriction.run(
      "iso-restr-tenant-other",
      "tenant-002",
      "institution",
      "institution-002",
      null,
      "authenticated-actor",
      "institutional_record",
      "resource-001",
      "learner.record.read",
      "deny",
      "other_tenant_deny",
      null,
      "active",
      "2026-11-19T00:00:00.000Z",
      "2026-11-20T00:00:00.000Z",
      "auth-iso-2",
      "prov-iso-2",
      "Cross-tenant deny should not apply",
      ts,
      ts
    );

    const trusted = await resolveContext();
    assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

    const sqlitePip = createSqlitePolicyInformationProviders(db, { now });

    const decision = await evaluateAuthorizationDecision({
      policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: sqlitePip,
      policyEvaluator: async () => ({
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      }),
      now
    });

    assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
    assert.equal(decision.decision_evidence.obligations.length, 0);

    let executed = false;
    const enforcement = await enforceAuthorizationDecision({
      decision,
      operationContext: {
        actor_ref: trusted.actor.actor_ref,
        action: request.action,
        resource_ref: request.resource_ref,
        tenant_id: trusted.tenant.tenant_id,
        resource_scope: {
          type: "institution_scoped",
          requesting_institution_id: trusted.institutional_membership.institution_id,
          resource_owner_institution_id: trusted.resource.record_owner_institution_id
        },
        principal: { type: "person" }
      },
      verifyAuthenticity: async () => true,
      checkRevocation: async () => ({ verified: true, revoked: false }),
      verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
      executeOperation: async () => {
        executed = true;
        return { ok: true };
      },
      now
    });

    assert.equal(executed, true);
    assert.equal(enforcement.status, ENFORCEMENT_STATUS.EXECUTED);
  } finally {
    db.close();
  }
});


test("missing restriction evidence envelope fails closed with INDETERMINATE", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  let evaluatorCalls = 0;
  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: policyProviders({
      restrictions: async () => undefined
    }),
    policyEvaluator: async () => {
      evaluatorCalls += 1;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      };
    },
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(evaluatorCalls, 0);
});
