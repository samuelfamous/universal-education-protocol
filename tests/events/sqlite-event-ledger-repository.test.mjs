
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSqliteEventLedgerRepository
} from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_REPOSITORY_RESULT
} from "../../src/events/event-ledger-repository.mjs";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

const AUTHORITY_REVISION = 1;

function seedTenant(databasePath, tenantId = trustedScope.tenant_id) {
  const database = new DatabaseSync(databasePath);

  try {
    const timestamp = "2026-11-20T05:00:00.000Z";

    database.prepare(`
      INSERT INTO tenants (
        tenant_id,
        display_name,
        status,
        created_at,
        updated_at
      ) VALUES (?, ?, 'active', ?, ?)
    `).run(
      tenantId,
      "Test tenant",
      timestamp,
      timestamp
    );

    const revision = database.prepare(`
      SELECT tenant_id, revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(tenantId);

   assert.ok(revision);
assert.equal(revision.tenant_id, tenantId);
assert.equal(revision.revision, 1);
  } finally {
    database.close();
  }
}

function createDatabase() {
  const directory = mkdtempSync(join(tmpdir(), "uep-ledger-"));
  const databasePath = join(directory, "ledger.sqlite");

  applyEventLedgerMigrations(databasePath);
  seedTenant(databasePath);

  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

function submission(overrides = {}) {
  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      event_type: "student.record.updated",
      tenant_id: "tenant-001",
      actor_ref: "actor-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "school-A"
    },
    canonical_content: "{\"event_id\":\"event-001\"}",
    disposition: "PENDING",
    received_at: "2026-11-20T05:00:00.000Z",
    ...overrides
  };
}

function transition(overrides = {}) {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized review",
    occurred_at: "2026-11-20T05:01:00.000Z",
    ...overrides
  };
}

function decisionEvidence(
  input,
  {
    tenantId = trustedScope.tenant_id,
    revision = AUTHORITY_REVISION,
    overrides = {}
  } = {}
) {
  const evidence = {
    evidence_schema_version: "0.4.0",
    decision_id: `decision:${input.transition_id}`,
    decision_request_id: `request:${input.transition_id}`,
    actor_ref: input.actor_ref,
    action: "event.disposition.transition",
    resource_ref: input.submission_id,
    tenant_scope: tenantId,
    outcome: "PERMIT",
    evaluated_at: "2026-11-20T05:00:30.000Z",
    policy_references: ["policy:test-disposition"],
    policy_version: "test-v1",
    evidence_references: [input.authorization_evidence_ref],
    enforcement_point_ref: "pep:test",
    obligations: [],
    validity: {
      valid_from: "2026-11-20T05:00:00.000Z",
      valid_until: "2027-11-20T05:00:00.000Z"
    },
    reason_code: "authorized",
    dependencies: [],
    principal: {
      type: "person"
    },
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id:
        trustedScope.record_owner_institution_id,
      resource_owner_institution_id:
        trustedScope.record_owner_institution_id
    },
    authority_revision: {
      tenant_id: tenantId,
      revision
    },
    operation_binding: {
      type: "event_disposition_transition",
      transition_id: input.transition_id,
      submission_id: input.submission_id,
      event_id: input.event_id,
      from_disposition: input.from_disposition,
      to_disposition: input.to_disposition,
      reason: input.reason
    }
  };

  return {
    ...evidence,
    ...overrides
  };
}

function submissionDecisionEvidence(
  input,
  {
    tenantId = trustedScope.tenant_id,
    revision = AUTHORITY_REVISION,
    resourceRef = "resource:submission-target-001",
    overrides = {}
  } = {}
) {
  return {
    evidence_schema_version: "0.5.0",
    decision_id: `decision:${input.submission_id}`,
    decision_request_id: `request:${input.submission_id}`,
    actor_ref: input.event.actor_ref,
    action: "event.submission.create",
    resource_ref: resourceRef,
    tenant_scope: tenantId,
    outcome: "PERMIT",
    authority_revision: {
      tenant_id: tenantId,
      revision
    },
    ...overrides
  };
}

function readAuthorityRevision(databasePath, tenantId = trustedScope.tenant_id) {
  const database = new DatabaseSync(databasePath);

  try {
    return database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(tenantId)?.revision;
  } finally {
    database.close();
  }
}

test("persists submissions and lifecycle history across repository restarts", async () => {
  const fixture = createDatabase();
  let repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    const accepted = transition();

    await repository.appendDispositionTransition(
      accepted,
      trustedScope,
      decisionEvidence(accepted)
    );

    repository.close();
    repository = createSqliteEventLedgerRepository(fixture.databasePath);

    const records = await repository.getSubmissionsByEventId(
      "event-001",
      trustedScope
    );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    const eligible =
      await repository.getEligibleAcceptedSubmissionsByEventId(
        "event-001",
        trustedScope
      );

    assert.equal(records.length, 1);
    assert.equal(records[0].disposition, "PENDING");
    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].current_disposition, "ACCEPTED");
    assert.equal(Object.isFrozen(eligible), true);
    assert.equal(Object.isFrozen(eligible[0]), true);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("records duplicate identity without accepting a second submission", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    const first = await repository.appendSubmission(
      submission(),
      trustedScope
    );

    const duplicate = await repository.appendSubmission(
      submission({
        submission_id: "submission-002"
      }),
      trustedScope
    );

    assert.equal(
      first.identity_result,
      EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
    );

    assert.equal(
      duplicate.identity_result,
      EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE
    );

    assert.equal(duplicate.disposition, "QUARANTINED");

    const restorePending = transition({
      transition_id: "transition-duplicate-pending",
      submission_id: "submission-002",
      from_disposition: "QUARANTINED",
      to_disposition: "PENDING"
    });

    await repository.appendDispositionTransition(
      restorePending,
      trustedScope,
      decisionEvidence(restorePending)
    );

    const attemptAcceptance = transition({
      transition_id: "transition-duplicate-accept",
      submission_id: "submission-002",
      from_disposition: "PENDING",
      to_disposition: "ACCEPTED"
    });

    await assert.rejects(
      repository.appendDispositionTransition(
        attemptAcceptance,
        trustedScope,
        decisionEvidence(attemptAcceptance)
      ),
      /Duplicate or conflicting event submissions cannot independently be accepted/
    );
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("integrity conflicts persist and suppress previously accepted eligibility", async () => {
  const fixture = createDatabase();
  let repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    const accepted = transition();

    await repository.appendDispositionTransition(
      accepted,
      trustedScope,
      decisionEvidence(accepted)
    );

    const conflict = await repository.appendSubmission(
      submission({
        submission_id: "submission-conflict",
        canonical_content: "{\"different\":true}"
      }),
      trustedScope
    );

    assert.equal(
      conflict.identity_result,
      EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
    );

    assert.equal(conflict.disposition, "QUARANTINED");

    repository.close();
    repository = createSqliteEventLedgerRepository(fixture.databasePath);

    const identity = await repository.getEventIdentity(
      "event-001",
      trustedScope
    );

    const eligible =
      await repository.getEligibleAcceptedSubmissionsByEventId(
        "event-001",
        trustedScope
      );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    assert.equal(identity.integrity_conflict_detected, true);
    assert.deepEqual(eligible, []);
    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects duplicate submission and transition identifiers", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    await assert.rejects(
      repository.appendSubmission(submission(), trustedScope),
      /Submission identity already exists/
    );

    const accepted = transition();

    await repository.appendDispositionTransition(
      accepted,
      trustedScope,
      decisionEvidence(accepted)
    );

    await assert.rejects(
      repository.appendDispositionTransition(
        accepted,
        trustedScope,
        decisionEvidence(accepted)
      ),
      /Disposition transition identity already exists/
    );
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects stale disposition transitions without changing accepted history", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    const accepted = transition();

    await repository.appendDispositionTransition(
      accepted,
      trustedScope,
      decisionEvidence(accepted)
    );

    const stale = transition({
      transition_id: "transition-stale",
      from_disposition: "PENDING",
      to_disposition: "REJECTED"
    });

    await assert.rejects(
      repository.appendDispositionTransition(
        stale,
        trustedScope,
        decisionEvidence(stale)
      ),
      /Stale disposition transition/
    );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects stale authority revisions before appending transition history", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    const staleEvidenceTransition = transition();

    const staleEvidence = decisionEvidence(staleEvidenceTransition, {
      revision: 1
    });

    assert.equal(readAuthorityRevision(fixture.databasePath), 1);

    // A tenant status mutation invokes the real authority revision trigger.
    const database = new DatabaseSync(fixture.databasePath);

    try {
      database.prepare(`
        UPDATE tenants
        SET status = 'suspended',
            updated_at = ?
        WHERE tenant_id = ?
      `).run(
        "2026-11-20T05:02:00.000Z",
        trustedScope.tenant_id
      );
    } finally {
      database.close();
    }

    assert.equal(readAuthorityRevision(fixture.databasePath), 2);

    await assert.rejects(
      repository.appendDispositionTransition(
        staleEvidenceTransition,
        trustedScope,
        staleEvidence
      )
    );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    assert.equal(history.length, 0);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects missing authorization evidence", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    await assert.rejects(
      repository.appendDispositionTransition(
        transition(),
        trustedScope
      ),
      /requires authorization decision evidence/
    );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    assert.equal(history.length, 0);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects mismatched authority tenant and operation binding", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    const input = transition();

    const wrongTenantEvidence = decisionEvidence(input, {
      tenantId: "tenant-other"
    });

    await assert.rejects(
      repository.appendDispositionTransition(
        input,
        trustedScope,
        wrongTenantEvidence
      )
    );

    const wrongBindingEvidence = decisionEvidence(input, {
      overrides: {
        operation_binding: {
          ...decisionEvidence(input).operation_binding,
          transition_id: "transition-other"
        }
      }
    });

    await assert.rejects(
      repository.appendDispositionTransition(
        input,
        trustedScope,
        wrongBindingEvidence
      )
    );

    const history = await repository.getDispositionHistory(
      "submission-001",
      trustedScope
    );

    assert.equal(history.length, 0);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("accepts a submission with matching authority-fenced evidence", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  const input = submission({
    submission_id: "submission-fenced-valid",
    event: {
      ...submission().event,
      event_id: "event-fenced-valid"
    }
  });

  const resourceRef = "resource:submission-target-001";

  try {
    assert.equal(readAuthorityRevision(fixture.databasePath), 1);

    await repository.appendFencedSubmission(
      input,
      trustedScope,
      submissionDecisionEvidence(input, { resourceRef }),
      resourceRef
    );

    const identity = await repository.getEventIdentity(
      input.event.event_id,
      trustedScope
    );

    const records = await repository.getSubmissionsByEventId(
      input.event.event_id,
      trustedScope
    );

    assert.ok(identity);
    assert.equal(records.length, 1);
    assert.equal(records[0].submission_id, input.submission_id);
    assert.equal(records[0].event.actor_ref, input.event.actor_ref);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects missing submission authorization evidence without writing", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  const input = submission({
    submission_id: "submission-fenced-missing",
    event: {
      ...submission().event,
      event_id: "event-fenced-missing"
    }
  });

  try {
    await assert.rejects(
      repository.appendFencedSubmission(
        input,
        trustedScope,
        undefined,
        "resource:submission-target-001"
      ),
      /requires authorization decision evidence/
    );

    assert.equal(
      await repository.getEventIdentity(input.event.event_id, trustedScope),
      null
    );

    assert.equal(
      (await repository.getSubmissionsByEventId(
        input.event.event_id,
        trustedScope
      )).length,
      0
    );
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects mismatched submission authorization evidence without writing", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  const resourceRef = "resource:submission-target-001";

  const cases = [
    {
      name: "wrong action",
      overrides: { action: "event.disposition.transition" }
    },
    {
      name: "wrong tenant",
      overrides: { tenant_scope: "tenant-other" }
    },
    {
      name: "wrong actor",
      overrides: { actor_ref: "actor-other" }
    },
    {
      name: "wrong resource",
      overrides: { resource_ref: "resource-other" }
    },
    {
      name: "wrong authority tenant",
      overrides: {
        authority_revision: {
          tenant_id: "tenant-other",
          revision: 1
        }
      }
    },
    {
      name: "invalid authority revision",
      overrides: {
        authority_revision: {
          tenant_id: trustedScope.tenant_id,
          revision: 0
        }
      }
    }
  ];

  try {
    for (const [index, scenario] of cases.entries()) {
      const input = submission({
        submission_id: `submission-fenced-mismatch-${index}`,
        event: {
          ...submission().event,
          event_id: `event-fenced-mismatch-${index}`
        }
      });

      const evidence = submissionDecisionEvidence(input, {
        resourceRef,
        overrides: scenario.overrides
      });

      await assert.rejects(
        repository.appendFencedSubmission(
          input,
          trustedScope,
          evidence,
          resourceRef
        ),
        undefined,
        scenario.name
      );

      assert.equal(
        await repository.getEventIdentity(input.event.event_id, trustedScope),
        null,
        `${scenario.name}: identity must not be written`
      );

      assert.equal(
        (await repository.getSubmissionsByEventId(
          input.event.event_id,
          trustedScope
        )).length,
        0,
        `${scenario.name}: submission must not be written`
      );
    }
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects stale submission authority revision before writing identity or submission", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  const input = submission({
    submission_id: "submission-fenced-stale",
    event: {
      ...submission().event,
      event_id: "event-fenced-stale"
    }
  });

  const resourceRef = "resource:submission-target-001";
  const staleEvidence = submissionDecisionEvidence(input, {
    revision: 1,
    resourceRef
  });

  try {
    assert.equal(readAuthorityRevision(fixture.databasePath), 1);

    // This real tenant mutation advances the authority revision through
    // the database trigger, invalidating the previously issued evidence.
    const database = new DatabaseSync(fixture.databasePath);

    try {
      database.prepare(`
        UPDATE tenants
        SET status = 'suspended',
updated_at = ?
WHERE tenant_id = ?
`).run(
"2026-11-20T05:02:00.000Z",
trustedScope.tenant_id
);
} finally {
database.close();
}

assert.equal(readAuthorityRevision(fixture.databasePath), 2);

await assert.rejects(
repository.appendFencedSubmission(
input,
trustedScope,
staleEvidence,
resourceRef
),
/Stale authorization evidence/
);

assert.equal(
await repository.getEventIdentity(input.event.event_id, trustedScope),
null
);

assert.equal(
(await repository.getSubmissionsByEventId(
input.event.event_id,
trustedScope
)).length,
0
);
} finally {
repository.close();
fixture.cleanup();
}
});

test("returns empty immutable collections for unknown records", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);

  try {
    assert.equal(
      await repository.getEventIdentity("missing-event", trustedScope),
      null
    );

    const records = await repository.getSubmissionsByEventId(
      "missing-event",
      trustedScope
    );

    const eligible =
      await repository.getEligibleAcceptedSubmissionsByEventId(
        "missing-event",
        trustedScope
      );

    const history = await repository.getDispositionHistory(
      "missing-submission",
      trustedScope
    );

    assert.deepEqual(records, []);
    assert.deepEqual(eligible, []);
    assert.deepEqual(history, []);

    assert.equal(Object.isFrozen(records), true);
    assert.equal(Object.isFrozen(eligible), true);
    assert.equal(Object.isFrozen(history), true);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("permission changes without policy-version changes and resource ownership shifts advance revision and invalidate stale writes", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    assert.equal(readAuthorityRevision(fixture.databasePath), 1);
    const db = new DatabaseSync(fixture.databasePath);
    try {
      const ts = "2026-11-20T05:01:00.000Z";
      const later = "2027-11-20T05:01:00.000Z";
      db.exec(`
        INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at)
        VALUES (\x27school-A\x27, \x27School A\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27),
               (\x27school-B\x27, \x27School B\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
        INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at)
        VALUES (\x27tenant-001\x27, \x27school-A\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27),
               (\x27tenant-001\x27, \x27school-B\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
        INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at)
        VALUES (\x27actor-001\x27, \x27person\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
        INSERT INTO authorization_roles (
          role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
          role_key, display_name, status, created_at, updated_at
        ) VALUES (
          \x27role-001\x27, \x27tenant-001\x27, \x27institution\x27, \x27school-A\x27, NULL,
          \x27grader\x27, \x27Grader\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27
        );
      `);
      const versionsBefore = db.prepare("SELECT COUNT(*) AS count FROM authorization_policy_versions").get().count;
      db.prepare("INSERT INTO authorization_permissions (permission_key, resource_type, action, description, status, created_at, updated_at) VALUES ('assignment.grade.write', 'assignment_grade', 'write', 'Write Assignment Grade', 'active', ?, ?)").run(ts, ts);
      const revBeforePerm = readAuthorityRevision(fixture.databasePath);
      db.prepare("INSERT INTO authorization_role_permissions (role_ref, permission_key, created_at, created_by_actor_ref) VALUES (\x27role-001\x27, \x27assignment.grade.write\x27, ?, \x27actor-001\x27)").run(ts);
      const revAfterPerm = readAuthorityRevision(fixture.databasePath);
      const versionsAfterPerm = db.prepare("SELECT COUNT(*) AS count FROM authorization_policy_versions").get().count;
      assert.ok(revAfterPerm > revBeforePerm);
      assert.equal(versionsAfterPerm, versionsBefore);
      const input = submission({ submission_id: "submission-ownership-shift", event: { ...submission().event, event_id: "event-ownership-shift" } });
      const resourceRef = "resource:ownership-target-001";
      const staleEvidence = submissionDecisionEvidence(input, { revision: revAfterPerm, resourceRef });
      db.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (\x27tenant-001\x27, ?, \x27institution_scoped\x27, \x27school-A\x27, NULL, \x27active\x27, ?, ?)").run(resourceRef, ts, ts);
      const revBeforeOwnershipShift = readAuthorityRevision(fixture.databasePath);
      assert.ok(revBeforeOwnershipShift > revAfterPerm);
      const shiftedEvidence = submissionDecisionEvidence(input, { revision: revBeforeOwnershipShift, resourceRef });
      db.prepare("UPDATE resource_ownership SET record_owner_institution_id = \x27school-B\x27, updated_at = ? WHERE tenant_id = \x27tenant-001\x27 AND resource_ref = ?").run(later, resourceRef);
      const revAfterOwnershipShift = readAuthorityRevision(fixture.databasePath);
      assert.ok(revAfterOwnershipShift > revBeforeOwnershipShift);
      await assert.rejects(repository.appendFencedSubmission(input, trustedScope, shiftedEvidence, resourceRef), /Stale authorization evidence/);
      assert.notEqual(staleEvidence.revision, revAfterOwnershipShift);
    } finally { db.close(); }
  } finally { repository.close(); fixture.cleanup(); }
});

test("rejects invalid database paths", () => {
  assert.throws(
    () => createSqliteEventLedgerRepository(""),
    /databasePath must be a non-empty string/
  );
});
