
import test from "node:test";
import assert from "node:assert/strict";

import {
  createInMemoryEventLedgerRepository
} from "../../src/events/in-memory-event-ledger-repository.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "institution-001"
});

const scopedMethods = new Set([
  "appendSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "getEligibleAcceptedSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

function withTrustedScope(repository) {
  return new Proxy(repository, {
    get(target, property) {
      const value = Reflect.get(target, property, target);

      if (typeof value !== "function") {
        return value;
      }

      if (scopedMethods.has(property)) {
        return (...args) => value.apply(target, [...args, trustedScope]);
      }

      return value.bind(target);
    }
  });
}

async function createSubmission(repository, submissionId, canonicalContent) {
  return repository.appendSubmission({
    submission_id: submissionId,
    event: {
      event_id: "event-001",
      event_type: "student.record.updated",
      payload: { status: "present" },
      tenant_id: trustedScope.tenant_id,
      record_scope: trustedScope.record_scope,
      record_owner_institution_id: trustedScope.record_owner_institution_id,
      platform_system_scope: null
    },
    canonical_content: canonicalContent,
    disposition: "PENDING"
  });
}

function transition(
  submissionId,
  transitionId,
  fromDisposition,
  toDisposition
) {
  return {
    transition_id: transitionId,
    submission_id: submissionId,
    event_id: "event-001",
    from_disposition: fromDisposition,
    to_disposition: toDisposition,
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized institutional review",
    occurred_at: "2026-11-20T05:00:00.000Z"
  };
}

async function moveQuarantinedSubmissionToPending(
  repository,
  submissionId,
  transitionId
) {
  await repository.appendDispositionTransition(
    transition(
      submissionId,
      transitionId,
      "QUARANTINED",
      "PENDING"
    )
  );
}

test("a duplicate cannot become accepted after quarantine is cleared", async () => {
  const repository = withTrustedScope(createInMemoryEventLedgerRepository());

  await createSubmission(repository, "submission-first", "{same-content}");
  const duplicate = await createSubmission(
    repository,
    "submission-duplicate",
    "{same-content}"
  );

  assert.equal(duplicate.identity_result, "DUPLICATE");
  assert.equal(duplicate.disposition, "QUARANTINED");

  await moveQuarantinedSubmissionToPending(
    repository,
    "submission-duplicate",
    "transition-duplicate-review"
  );

  await assert.rejects(
    repository.appendDispositionTransition(
      transition(
        "submission-duplicate",
        "transition-duplicate-accept",
        "PENDING",
        "ACCEPTED"
      )
    ),
    /duplicate|identity|independently|accepted/i
  );
});

test("an integrity conflict cannot become accepted after quarantine is cleared", async () => {
  const repository = withTrustedScope(createInMemoryEventLedgerRepository());

  await createSubmission(repository, "submission-first", "{original-content}");
  const conflict = await createSubmission(
    repository,
    "submission-conflict",
    "{different-content}"
  );

  assert.equal(conflict.identity_result, "INTEGRITY_CONFLICT");
  assert.equal(conflict.disposition, "QUARANTINED");

  await moveQuarantinedSubmissionToPending(
    repository,
    "submission-conflict",
    "transition-conflict-review"
  );

  await assert.rejects(
    repository.appendDispositionTransition(
      transition(
        "submission-conflict",
        "transition-conflict-accept",
        "PENDING",
        "ACCEPTED"
      )
    ),
    /conflict|identity|independently|accepted/i
  );
});

test("a first-seen submission remains eligible for acceptance without conflict", async () => {
  const repository = withTrustedScope(createInMemoryEventLedgerRepository());

  const first = await createSubmission(
    repository,
    "submission-first",
    "{original-content}"
  );

  assert.equal(first.identity_result, "FIRST_SEEN");

  const result = await repository.appendDispositionTransition(
    transition(
      "submission-first",
      "transition-first-accept",
      "PENDING",
      "ACCEPTED"
    )
  );

  assert.equal(result.to_disposition, "ACCEPTED");
});

test("a later integrity conflict blocks acceptance of the original submission", async () => {
  const repository = withTrustedScope(createInMemoryEventLedgerRepository());

  const first = await createSubmission(
    repository,
    "submission-first",
    "{original-content}"
  );

  assert.equal(first.identity_result, "FIRST_SEEN");

  const conflict = await createSubmission(
    repository,
    "submission-conflict",
    "{different-content}"
  );

  assert.equal(conflict.identity_result, "INTEGRITY_CONFLICT");

  await assert.rejects(
    repository.appendDispositionTransition(
      transition(
        "submission-first",
        "transition-first-after-conflict",
        "PENDING",
        "ACCEPTED"
      )
    ),
    /conflict|identity|acceptance|blocked/i
  );
});

test("a conflict discovered after acceptance preserves the original acceptance history", async () => {
  const repository = withTrustedScope(createInMemoryEventLedgerRepository());

  const first = await createSubmission(
    repository,
    "submission-first",
    "{original-content}"
  );

  assert.equal(first.identity_result, "FIRST_SEEN");

  await repository.appendDispositionTransition(
    transition(
      "submission-first",
      "transition-first-accept",
      "PENDING",
      "ACCEPTED"
    )
  );

  const conflict = await createSubmission(
    repository,
    "submission-conflict",
    "{different-content}"
  );

  assert.equal(conflict.identity_result, "INTEGRITY_CONFLICT");
  assert.equal(conflict.disposition, "QUARANTINED");

  const identity = await repository.getEventIdentity("event-001");

  assert.equal(identity.integrity_conflict_detected, true);
  assert.equal(identity.first_submission_id, "submission-first");

  const originalHistory = await repository.getDispositionHistory(
    "submission-first"
  );

  assert.equal(originalHistory.length, 1);
  assert.equal(originalHistory[0].to_disposition, "ACCEPTED");

  const conflictHistory = await repository.getDispositionHistory(
    "submission-conflict"
  );

  assert.deepEqual(conflictHistory, []);
});
