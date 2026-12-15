import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { createEventLedgerLifecycle } from "../../src/persistence/event-ledger-lifecycle.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import {
  createSqliteIdentityAuthorityRepository,
  createSqliteTrustedContextProviders
} from "../../src/authorization/sqlite-identity-authority.mjs";
import assert from "node:assert/strict";
import { createEventSubmissionService } from "../../src/application/event-submission-service.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import { createInMemoryEventLedgerRepository } from "../../src/events/in-memory-event-ledger-repository.mjs";

const fixedNow = () => new Date("2026-11-19T16:00:00.000Z");

function makeEvent(overrides = {}) {
  return {
    event_id: "event-001",
    event_type: "attendance.recorded",
    schema_version: "0.1.0",
    record_scope: "institution_scoped",
    tenant_id: "tenant-001",
    origin_institution_id: "institution-002",
    record_owner_institution_id: "institution-002",
    actor_institution_context: "institution-001",
    actor_ref: "authenticated-actor",
    source_device_ref: "device-001",
    occurred_at: "2026-11-19T10:00:00Z",
    recorded_at: "2026-11-19T10:00:01Z",
    payload: { learner_ref: "learner-001", status: "present" },
    ...overrides
  };
}

function makeSubmission(eventOverrides = {}) {
  return {
    submission_id: "submission-001",
    event: makeEvent(eventOverrides)
  };
}

function makePolicyProviders() {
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
      [{ permission: "event.submission.create" }],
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
    }, "policy-source-001")
  };
}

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

function makeService(overrides = {}) {
  const repository = overrides.repository ?? createInMemoryEventLedgerRepository();
  let appendCalls = 0;
  const originalAppend = repository.appendFencedSubmission.bind(repository);
  repository.appendFencedSubmission = async (...args) => {
    appendCalls += 1;
    return originalAppend(...args);
  };

  const providers = {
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
    resolveTenantAuthorityRevision: async ({ trustedTenant }) => ({
      verified: true,
      tenant_id: trustedTenant.tenant_id,
      revision: 1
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
      resource_ref: "resource-001",
          resource_type: "event",
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "institution-002"
    })
  };

  const permit = {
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

  const service = createEventSubmissionService({
    repository,
    trustedContextProviderFactory: overrides.trustedContextProviderFactory ?? (() => ({
      ...providers,
      ...overrides.trustedContextProviders
    })),
    policyInformationProviders: makePolicyProviders(),
    policyAuthorityResolver: overrides.policyAuthorityResolver ?? testPolicyAuthorityResolver,
    policyEvaluator: overrides.policyEvaluator ?? (async () => ({
      outcome: "PERMIT",
      ...permit
    })),
    resolveSubmissionContext: overrides.resolveSubmissionContext ?? (async () => ({
      resource_ref: "resource-001",
          resource_type: "event",
      tenant_context: "tenant-001",
      institution_context: "institution-001",
      purpose: "instruction",
      enforcement_context: "pep-001"
    })),
    verifyAuthenticity: overrides.verifyAuthenticity ?? (async () => true),
    checkRevocation: overrides.checkRevocation ?? (async () => ({
      verified: true,
      revoked: false
    })),
    verifyDependencySnapshot: async () => ({
      verified: true,
      current: true
    }),
    verifyPolicyAuthorityCurrent: overrides.verifyPolicyAuthorityCurrent ?? verifyTestPolicyAuthorityCurrent,
    idFactory: () => "decision-001",
    now: fixedNow
  });

  return { service, repository, getAppendCalls: () => appendCalls };
}

test("missing authenticated principal is rejected before context resolution", async () => {
  let resolverCalls = 0;
  let factoryCalls = 0;

  const fixture = makeService({
    trustedContextProviderFactory: () => {
      factoryCalls += 1;
      return {};
    },
    resolveSubmissionContext: async () => {
      resolverCalls += 1;
      return { resource_ref: "resource-001" };
    }
  });

  const result = await fixture.service.submitEvent({
    submission: makeSubmission()
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.reason, "authenticated_principal_unavailable");
  assert.equal(resolverCalls, 0);
  assert.equal(factoryCalls, 0);
  assert.equal(fixture.getAppendCalls(), 0);
});

test("unverified authenticated principal is rejected before context resolution", async () => {
  let resolverCalls = 0;

  const fixture = makeService({
    resolveSubmissionContext: async () => {
      resolverCalls += 1;
      return { resource_ref: "resource-001" };
    }
  });

  const result = await fixture.service.submitEvent({
    submission: makeSubmission(),
    authenticatedPrincipal: {
      verified: false,
      issuer: "https://identity.example.test",
      subject: "user-001"
    }
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.reason, "authenticated_principal_unavailable");
  assert.equal(resolverCalls, 0);
  assert.equal(fixture.getAppendCalls(), 0);
});

test("concurrent submissions create separate trusted provider sets for each principal", async () => {
  const subjects = [];

  const fixture = makeService({
    trustedContextProviderFactory: ({ authenticatedPrincipal }) => {
      subjects.push(authenticatedPrincipal.subject);
      return {};
    }
  });

  const submitFor = (subject) => fixture.service.submitEvent({
    submission: makeSubmission(),
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject
    }
  });

  const results = await Promise.all([
    submitFor("actor-first"),
    submitFor("actor-second")
  ]);

  assert.equal(results.length, 2);
  assert.ok(results.every((result) => result.status === "unavailable"));
  assert.deepEqual(subjects.sort(), ["actor-first", "actor-second"]);
  assert.equal(fixture.getAppendCalls(), 0);
});


test("concurrent submissions resolve each verified identity to its own SQLite actor", async () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-submission-identity-"));
  const database = new DatabaseSync(join(directory, "authority.sqlite"));
  const timestamp = "2026-11-01T00:00:00.000Z";

  try {
    runSqliteMigrations(database, SQLITE_MIGRATIONS);
    database.exec(`
      INSERT INTO tenants
        (tenant_id, display_name, status, created_at, updated_at)
      VALUES
        ('tenant-001', 'Tenant One', 'active', '${timestamp}', '${timestamp}');

      INSERT INTO institutions
        (institution_id, display_name, status, created_at, updated_at)
      VALUES
        ('institution-001', 'Institution One', 'active', '${timestamp}', '${timestamp}'),
        ('institution-002', 'Institution Two', 'active', '${timestamp}', '${timestamp}');

      INSERT INTO tenant_institutions
        (tenant_id, institution_id, status, created_at, updated_at)
      VALUES
        ('tenant-001', 'institution-001', 'active', '${timestamp}', '${timestamp}'),
        ('tenant-001', 'institution-002', 'active', '${timestamp}', '${timestamp}');

      INSERT INTO actors
        (actor_ref, actor_type, status, created_at, updated_at)
      VALUES
        ('authenticated-actor', 'person', 'active', '${timestamp}', '${timestamp}'),
        ('actor-second', 'person', 'active', '${timestamp}', '${timestamp}');

      INSERT INTO actor_identities
        (identity_ref, actor_ref, issuer, subject, status, created_at)
      VALUES
        ('identity-first', 'authenticated-actor', 'https://identity.example.test', 'user-001', 'active', '${timestamp}'),
        ('identity-second', 'actor-second', 'https://identity.example.test', 'user-002', 'active', '${timestamp}');

      INSERT INTO tenant_memberships
        (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at)
      VALUES
        ('tenant-membership-first', 'tenant-001', 'authenticated-actor', 'active', '${timestamp}', NULL, '${timestamp}', '${timestamp}'),
        ('tenant-membership-second', 'tenant-001', 'actor-second', 'active', '${timestamp}', NULL, '${timestamp}', '${timestamp}');

      INSERT INTO institution_memberships
        (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at)
      VALUES
        ('membership-first', 'tenant-001', 'institution-001', 'authenticated-actor', 'active', '${timestamp}', '${timestamp}'),
        ('membership-second', 'tenant-001', 'institution-001', 'actor-second', 'active', '${timestamp}', '${timestamp}');

      INSERT INTO resource_ownership
        (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, status, created_at, updated_at)
      VALUES
        ('tenant-001', 'resource-001', 'event', 'institution_scoped', 'institution-002', 'active', '${timestamp}', '${timestamp}');
    `);

    const identityRepository = createSqliteIdentityAuthorityRepository(
      database,
      { now: () => fixedNow().toISOString() }
    );

    const fixture = makeService({
      trustedContextProviderFactory: ({ authenticatedPrincipal }) =>
        createSqliteTrustedContextProviders({
          repository: identityRepository,
          authenticatedPrincipal
        })
    });

    const submitFor = (subject, actorRef, suffix) => {
      const submission = makeSubmission({ actor_ref: actorRef });
      submission.submission_id = `submission-${suffix}`;
      submission.event.event_id = `event-${suffix}`;

      return fixture.service.submitEvent({
        submission,
        requestId: `request-${suffix}`,
        authenticatedPrincipal: {
          verified: true,
          issuer: "https://identity.example.test",
          subject
        }
      });
    };

    const [first, second] = await Promise.all([
      submitFor("user-001", "authenticated-actor", "first"),
      submitFor("user-002", "actor-second", "second")
    ]);

    assert.equal(first.status, "accepted");
    assert.equal(second.status, "accepted");
    assert.equal(fixture.getAppendCalls(), 2);

    const forged = await submitFor(
      "user-001",
      "actor-second",
      "forged"
    );
    assert.equal(forged.status, "unavailable");
    assert.equal(forged.reason, "event_trusted_context_mismatch");
    assert.equal(fixture.getAppendCalls(), 2);

    database.prepare(
      "UPDATE actors SET status = ? WHERE actor_ref = ?"
    ).run("suspended", "actor-second");

    const suspended = await submitFor(
      "user-002",
      "actor-second",
      "suspended"
    );
    assert.equal(suspended.status, "unavailable");
    assert.equal(fixture.getAppendCalls(), 2);

    const unknown = await submitFor(
      "unknown-user",
      "authenticated-actor",
      "unknown"
    );
    assert.equal(unknown.status, "unavailable");
    assert.equal(fixture.getAppendCalls(), 2);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("authorized submission is recorded provisionally under the trusted resource owner", async () => {
  const fixture = makeService();
  const result = await fixture.service.submitEvent({
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject: "user-001"
    },
    submission: makeSubmission(),
    requestId: "request-001"
  });

  assert.equal(result.status, "accepted");
  assert.equal(result.data.submission_id, "submission-001");
  assert.equal(result.data.disposition, "PENDING");
  assert.equal(result.data.authoritative_acceptance, false);
  assert.equal(fixture.getAppendCalls(), 1);
});

test("policy denial prevents any ledger write", async () => {
  const fixture = makeService({
    policyEvaluator: async () => ({
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason_code: "policy_denied",
      policy_references: ["policy-001"],
      policy_version: "policy-set-v1",
      evidence_references: ["permission-source-001"],
      enforcement_point_ref: "pep-001",
      validity: {
        valid_from: "2026-11-19T15:00:00.000Z",
        valid_until: "2026-11-19T17:00:00.000Z"
      },
      obligations: []
    })
  });

  const result = await fixture.service.submitEvent({
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject: "user-001"
    },
    submission: makeSubmission()
  });

  assert.equal(result.status, "denied");
  assert.equal(fixture.getAppendCalls(), 0);
});

test("a forged event actor is rejected before policy evaluation or ledger write", async () => {
  let evaluatorCalls = 0;
  const fixture = makeService({
    policyEvaluator: async () => {
      evaluatorCalls += 1;
      return { outcome: "PERMIT" };
    }
  });

  const result = await fixture.service.submitEvent({
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject: "user-001"
    },
    submission: makeSubmission({ actor_ref: "forged-actor" })
  });

  assert.equal(result.status, "unavailable");
  assert.equal(evaluatorCalls, 0);
  assert.equal(fixture.getAppendCalls(), 0);
});

test("failed decision authenticity verification prevents ledger write", async () => {
  const fixture = makeService({
    verifyAuthenticity: async () => false
  });

  const result = await fixture.service.submitEvent({
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject: "user-001"
    },
    submission: makeSubmission()
  });

  assert.equal(result.status, "unavailable");
  assert.equal(fixture.getAppendCalls(), 0);
});

test("event tenant mismatch prevents ledger write", async () => {
  const fixture = makeService();

  const result = await fixture.service.submitEvent({
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://identity.example.test",
      subject: "user-001"
    },
    submission: makeSubmission({ tenant_id: "tenant-forged" })
  });

  assert.equal(result.status, "unavailable");
  assert.equal(fixture.getAppendCalls(), 0);
});


test("real SQLite persistence records an authorized submission provisionally", async () => {
  const directory = await mkdtemp(join(tmpdir(), "uep-event-ledger-"));
  const databaseLifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: "uep.sqlite" },
    cwd: directory,
    migrations: SQLITE_MIGRATIONS
  });
  const ledgerLifecycle = createEventLedgerLifecycle({ databaseLifecycle });

  try {
    const startup = await ledgerLifecycle.start();
    assert.equal(startup.ready, true);

    databaseLifecycle.getDatabase().prepare(`
      INSERT INTO tenants (
        tenant_id,
        display_name,
        status,
        created_at,
        updated_at
      ) VALUES (?, ?, 'active', ?, ?)
`).run(
"tenant-001",
"Tenant 001",
"2026-11-19T15:00:00.000Z",
"2026-11-19T15:00:00.000Z"
);

const repository = ledgerLifecycle.getRepository();
    const fixture = makeService({ repository });
    const result = await fixture.service.submitEvent({
      authenticatedPrincipal: {
        verified: true,
        issuer: "https://identity.example.test",
        subject: "user-001"
      },
      submission: makeSubmission(),
      requestId: "sqlite-request-001"
    });

    assert.equal(result.status, "accepted");
    assert.equal(result.data.disposition, "PENDING");
    assert.equal(result.data.authoritative_acceptance, false);

    const trustedScope = {
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "institution-002"
    };
    const records = await repository.getSubmissionsByEventId(
      "event-001",
      trustedScope
    );
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId(
      "event-001",
      trustedScope
    );

    assert.equal(records.length, 1);
    assert.equal(records[0].submission_id, "submission-001");
    assert.equal(records[0].disposition, "PENDING");
    assert.equal(eligible.length, 0);
  } finally {
    await ledgerLifecycle.close();
    await rm(directory, { recursive: true, force: true });
  }
});
