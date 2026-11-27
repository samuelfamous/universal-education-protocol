
import test from "node:test";
import assert from "node:assert/strict";

import {
  createInMemoryEventLedgerRepository
} from "../../src/events/in-memory-event-ledger-repository.mjs";

import {
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

import {
  EVENT_DISPOSITION_TRANSITION_ACTION,
  transitionEventDisposition
} from "../../src/events/event-disposition-lifecycle.mjs";

const FIXED_TIME = "2026-11-19T16:00:00.000Z";

const TRUSTED_SCOPE = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
  record_owner_institution_id: "institution-002"
});

function withTrustedScope(repository) {
  const scopedMethods = new Set([
    "appendSubmission",
    "appendDispositionTransition",
    "getDispositionHistory"
  ]);

  return new Proxy(repository, {
    get(target, property) {
      const value = Reflect.get(target, property, target);

      if (
        typeof value !== "function" ||
        !scopedMethods.has(property)
      ) {
        return typeof value === "function"
          ? value.bind(target)
          : value;
      }

      return (...args) => {
        const suppliedScope = args[1];

        return value.call(
          target,
          args[0],
          suppliedScope ?? TRUSTED_SCOPE
        );
      };
    }
  });
}

function input(overrides = {}) {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    tenant_context: "tenant-001",
    institution_context: "institution-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Institutional review completed",
    occurred_at: "2026-11-20T05:00:00.000Z",
    ...overrides
  };
}

async function repositoryWithSubmission() {
  const repository = withTrustedScope(
    createInMemoryEventLedgerRepository()
  );

  await repository.appendSubmission({
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      tenant_id: TRUSTED_SCOPE.tenant_id,
      record_scope: TRUSTED_SCOPE.record_scope,
      record_owner_institution_id:
        TRUSTED_SCOPE.record_owner_institution_id,
      payload: { status: "present" }
    },
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "present"
    }),
    disposition: "PENDING"
  });

  return repository;
}

function trustedProviders(overrides = {}) {
  return {
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "actor-001",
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
      actor_ref: "actor-001",
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      membership_ref: "membership-001"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_ref: "submission-001",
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
    permissions: async () =>
      evidence(
        [{ permission: "event.disposition.transition" }],
        "permission-source-001"
      ),
    relationships: async () =>
      evidence(
        [{ relationship: "institution_member" }],
        "relationship-source-001"
      ),
    restrictions: async () =>
      evidence([], "restriction-source-001"),
    delegations: async () =>
      evidence([], "delegation-source-001"),
    policyMetadata: async () =>
      evidence(
        {
          policy_version: "policy-set-v1",
          policy_references: ["policy-001"]
        },
        "policy-source-001"
      ),
    ...overrides
  };
}

function policyResult(overrides = {}) {
  return {
    outcome: "PERMIT",
    reason_code: "explicit_policy_permit",
    policy_references: ["policy-001"],
    policy_version: "policy-set-v1",
    evidence_references: ["evidence-001"],
    enforcement_point_ref: "pep-001",
    validity: {
      valid_from: "2026-11-19T15:00:00.000Z",
      valid_until: "2026-11-19T17:00:00.000Z"
    },
    obligations: [],
    ...overrides
  };
}

function authorizationDependencies(overrides = {}) {
  return {
    trustedContextProviders: trustedProviders(
      overrides.trustedContextProviders
    ),
    policyInformationProviders: policyProviders(
      overrides.policyInformationProviders
    ),
    policyEvaluator:
      overrides.policyEvaluator ??
      (async () => policyResult()),
    idFactory: () => "decision-001",
    verifyAuthenticity:
      overrides.verifyAuthenticity ?? (async () => true),
    checkRevocation:
      overrides.checkRevocation ??
      (async () => ({ verified: true, revoked: false })),
    now: overrides.now ?? (() => new Date(FIXED_TIME)),
    verifyObligations: overrides.verifyObligations
  };
}

async function assertNoTransition(repository) {
  assert.deepEqual(
    await repository.getDispositionHistory("submission-001"),
    []
  );
}

test("exports the disposition transition authorization action", () => {
  assert.equal(
    EVENT_DISPOSITION_TRANSITION_ACTION,
    "event.disposition.transition"
  );
});

test("persists a transition only after trusted authorization and enforcement", async () => {
  const repository = await repositoryWithSubmission();

  const result = await transitionEventDisposition(
    input(),
    repository,
    authorizationDependencies()
  );

  assert.equal(result.status, "executed");
  assert.equal(result.decision_id, "decision-001");
  assert.equal(result.transition.transition_id, "transition-001");
  assert.equal(result.transition.to_disposition, "ACCEPTED");
  assert.equal(result.transition.actor_ref, "actor-001");
  assert.equal(
    result.transition.authorization_evidence_ref,
    "evidence-001"
  );

  const history = await repository.getDispositionHistory("submission-001");
  assert.equal(history.length, 1);
  assert.equal(history[0].actor_ref, "actor-001");
  assert.equal(history[0].to_disposition, "ACCEPTED");
});

test("rejects a claimed actor that differs from the trusted authenticated actor", async () => {
  const repository = await repositoryWithSubmission();
  let policyEvaluatorCalled = false;

  await assert.rejects(
    transitionEventDisposition(
      input({ actor_ref: "forged-actor" }),
      repository,
      authorizationDependencies({
        policyEvaluator: async () => {
          policyEvaluatorCalled = true;
          return policyResult();
        }
      })
    ),
    /Claimed actor does not match/
  );

  assert.equal(policyEvaluatorCalled, false);
  await assertNoTransition(repository);
});

test("rejects a policy decision that does not contain the supplied evidence reference", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        policyEvaluator: async () =>
          policyResult({
            evidence_references: ["different-evidence"]
          })
      })
    ),
    /Authorization evidence reference/
  );

  await assertNoTransition(repository);
});

test("does not persist when the policy decision denies the operation", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        policyEvaluator: async () =>
          policyResult({
            outcome: "DENY",
            reason_code: "policy_denied"
          })
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when decision authenticity verification fails", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        verifyAuthenticity: async () => false
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when decision authenticity verification throws", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        verifyAuthenticity: async () => {
          throw new Error("Authenticity provider unavailable");
        }
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when the authorization evidence is revoked", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        checkRevocation: async () => ({
          verified: true,
          revoked: true
        })
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when revocation status cannot be verified", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        checkRevocation: async () => ({
          verified: false,
          revoked: false
        })
      })
    )
  );

  await assertNoTransition(repository);
});

test("fails closed when trusted actor resolution is unavailable", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        trustedContextProviders: {
          resolveAuthenticatedActor: async () => {
            throw new Error("Identity provider unavailable");
          }
        }
      })
    )
  );

  await assertNoTransition(repository);
});

test("rejects a resource resolved in a different tenant", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        trustedContextProviders: {
          resolveResource: async () => ({
            verified: true,
            resource_ref: "submission-001",
            tenant_id: "different-tenant",
            record_owner_institution_id: "institution-002"
          })
        }
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when policy information cannot be established", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        policyInformationProviders: {
          permissions: async () => {
            throw new Error("Permission source unavailable");
          }
        }
      })
    )
  );

  await assertNoTransition(repository);
});

test("does not persist when the repository rejects a stale transition", async () => {
  const repository = await repositoryWithSubmission();

  await repository.appendDispositionTransition({
    transition_id: "existing-transition",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "QUARANTINED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Initial review",
    occurred_at: "2026-11-20T04:00:00.000Z"
  });

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies()
    )
  );

  const history = await repository.getDispositionHistory("submission-001");
  assert.equal(history.length, 1);
  assert.equal(history[0].to_disposition, "QUARANTINED");
});

test("rejects malformed lifecycle input before authorization providers run", async () => {
  const repository = await repositoryWithSubmission();
  let providerCalled = false;
  const invalid = input();
  delete invalid.tenant_context;

  await assert.rejects(
    transitionEventDisposition(
      invalid,
      repository,
      authorizationDependencies({
        trustedContextProviders: {
          resolveAuthenticatedActor: async () => {
            providerCalled = true;
            return {
              verified: true,
              active: true,
              actor_ref: "actor-001",
              actor_type: "person"
            };
          }
        }
      })
    ),
    /tenant_context/
  );

  assert.equal(providerCalled, false);
  await assertNoTransition(repository);
});

test("requires the complete authorization dependency set", async () => {
  const repository = await repositoryWithSubmission();

  await assert.rejects(
    transitionEventDisposition(input(), repository, undefined),
    /authorization dependencies/
  );

  await assert.rejects(
    transitionEventDisposition(
      input(),
      repository,
      authorizationDependencies({
        verifyAuthenticity: "invalid-verifier"
      })
    ),
    /verifyAuthenticity/
  );

  await assertNoTransition(repository);
});

test("does not persist when a permit expires between PDP evaluation and PEP enforcement", async () => {
  const repository = await repositoryWithSubmission();
  const times = [
    "2026-11-19T16:00:00.000Z",
    "2026-11-19T16:00:00.000Z",
    "2026-11-19T16:00:00.000Z",
    "2026-11-19T16:00:00.000Z",
    "2026-11-19T18:00:00.000Z"
  ];
  let clockCalls = 0;

  const dependencies = authorizationDependencies({
    now: () => {
      const value = times[Math.min(clockCalls, times.length - 1)];
      clockCalls += 1;
      return new Date(value);
    }
  });

  await assert.rejects(
    transitionEventDisposition(input(), repository, dependencies),
    /not authorized and persisted/
  );

  assert.equal(clockCalls, 6);
  await assertNoTransition(repository);
});

test("does not persist when the live authorization clock returns an invalid time", async () => {
  const repository = await repositoryWithSubmission();
  const times = [
    new Date(FIXED_TIME),
    new Date(FIXED_TIME),
    new Date(FIXED_TIME),
    "not-a-valid-timestamp"
  ];
  let clockCalls = 0;

  const dependencies = authorizationDependencies({
    now: () => times[clockCalls++]
  });

  await assert.rejects(
    transitionEventDisposition(input(), repository, dependencies),
    /not authorized and persisted/
  );

  assert.equal(clockCalls, 4);
  await assertNoTransition(repository);
});
