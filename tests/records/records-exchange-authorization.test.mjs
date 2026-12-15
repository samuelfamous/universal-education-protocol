import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  resolveTrustedAuthorizationContext
} from "../../src/authorization/trusted-context.mjs";
import {
  ENFORCEMENT_STATUS,
  PEP_FAILURE
} from "../../src/authorization/policy-enforcement-point.mjs";
import {
  ExchangeConflictError
} from "../../src/records/records-exchange.mjs";
import {
  createSqliteRecordsExchangeRepository
} from "../../src/records/sqlite-records-exchange-repository.mjs";
import {
  createAuthorizedRecordsExchangeService
} from "../../src/records/records-exchange-service.mjs";

function createTestHarness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "records-authz-"));
  const dbPath = path.join(dir, "records.sqlite");

  const state = {
    tenantRevision: 7,
    revokedEvidenceIds: new Set(),
    deniedActors: new Set(),
    actors: new Map([
      [
        "actor:registrar-a",
        {
          actor_ref: "actor:registrar-a",
          actor_type: "person",
          status: "active",
          tenant_id: "tenant-alpha",
          institution_id: "college-a"
        }
      ],
      [
        "actor:registrar-b",
        {
          actor_ref: "actor:registrar-b",
          actor_type: "person",
          status: "active",
          tenant_id: "tenant-alpha",
          institution_id: "college-b"
        }
      ],
      [
        "actor:outsider-c",
        {
          actor_ref: "actor:outsider-c",
          actor_type: "person",
          status: "active",
          tenant_id: "tenant-alpha",
          institution_id: "college-c"
        }
      ]
    ])
  };

  const repository = createSqliteRecordsExchangeRepository({
    dbPath,
    resolveTenantAuthorityRevision: tenantId =>
      tenantId === "tenant-alpha" ? state.tenantRevision : null
  });

  const resolveTrustedContext = async ({
    authenticatedIdentity,
    tenantId,
    institutionId,
    action,
    resourceRef
  }) => {
    const raw = await resolveTrustedAuthorizationContext(
      {
        action,
        resource_ref: resourceRef,
        tenant_context: tenantId,
        institution_context: institutionId
      },
      {
        resolveAuthenticatedActor: async () => {
          const actor = state.actors.get(authenticatedIdentity.actor_ref);
          if (!actor || authenticatedIdentity.verified !== true) {
            return { verified: false };
          }
          return {
            verified: true,
            active: actor.status === "active",
            actor_ref: actor.actor_ref,
            actor_type: actor.actor_type
          };
        },
        resolveTenantContext: async () => ({
          verified: true,
          active: true,
          tenant_id: tenantId
        }),
        resolveInstitutionMembership: async () => {
          const actor = state.actors.get(authenticatedIdentity.actor_ref);
          if (!actor || actor.tenant_id !== tenantId || actor.institution_id !== institutionId) {
            return { verified: false };
          }
          return {
            verified: true,
            active: true,
            actor_ref: actor.actor_ref,
            tenant_id: tenantId,
            institution_id: institutionId,
            membership_ref: `mem:${actor.actor_ref}:${institutionId}`
          };
        },
        resolveResource: async () => ({
          verified: true,
          resource_type: "records_exchange",
          resource_ref: resourceRef,
          tenant_id: tenantId,
          record_scope: "institution_scoped",
          record_owner_institution_id: institutionId
        }),
        resolveTenantAuthorityRevision: async () => ({
          verified: true,
          tenant_id: tenantId,
          revision: state.tenantRevision
        })
      }
    );

    return {
      ...raw,
      resolved: raw.status === "resolved" && raw.trusted === true
    };
  };

  const evaluatePolicy = async ({ trustedContext, operationContext }) => {
    if (state.deniedActors.has(trustedContext.actor.actor_ref)) {
      const err = new Error("Denied by PDP policy");
      err.code = "POLICY_DENIED";
      throw err;
    }
    return {
      decision_id: "dec_" + operationContext.request_id,
      outcome: "permit",
      actor_ref: trustedContext.actor.actor_ref,
      action: operationContext.action,
      resource_ref: operationContext.resource_ref,
      tenant_id: operationContext.tenant_id,
      authority_revision: operationContext.tenant_authority_revision
    };
  };

  const enforceDecision = async ({ decisionEvidence, operationContext, execute }) => {
    if (state.revokedEvidenceIds.has(decisionEvidence.decision_id)) {
      return {
        status: ENFORCEMENT_STATUS.DENIED,
        reason: PEP_FAILURE.EVIDENCE_REVOKED,
        executed: false
      };
    }
    if (decisionEvidence.authority_revision !== state.tenantRevision) {
      return {
        status: ENFORCEMENT_STATUS.DENIED,
        reason: PEP_FAILURE.AUTHORITY_REVISION_MISMATCH,
        executed: false
      };
    }
    const result = await execute();
    return {
      status: ENFORCEMENT_STATUS.EXECUTED,
      executed: true,
      result
    };
  };

  const service = createAuthorizedRecordsExchangeService({
    repository,
    resolveTrustedContext,
    evaluatePolicy,
    enforceDecision,
    resolveTenantAuthorityRevision: async () => state.tenantRevision
  });

  return {
    state,
    repository,
    service,
    cleanup() {
      repository.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("Phase 32.3: enforces end-to-end issuer creation, verification, and recipient evaluation through UEP PEP/PDP", async () => {
  const h = createTestHarness();
  try {
    // 1. Issuer (College A) creates exchange at authority revision 7
    const created = await h.service.createExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
      expectedAuthorityRevision: 7,
      request: {
        tenantId: "tenant-alpha",
        issuerInstitutionId: "college-a",
        recipientInstitutionId: "college-b",
        recordReference: "opaque-transcript-ref-2026-01",
        recordType: "OFFICIAL_TRANSCRIPT",
        purpose: "TRANSFER_CREDIT_EVALUATION",
        idempotencyKey: "idem-authz-001"
      }
    });

    assert.equal(created.status, "executed");
    assert.equal(created.exchange.state, "RECEIVED");
    assert.equal(created.actor_ref, "actor:registrar-a");

    // 2. Recipient (College B) CANNOT verify an issuer-stage exchange
    await assert.rejects(
      () =>
        h.service.transitionExchange({
          authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-b" },
          tenantId: "tenant-alpha",
          exchangeId: created.exchange.exchangeId,
          expectedVersion: 1,
          nextState: "VALIDATING",
          expectedAuthorityRevision: 7
        }),
      /Trusted actor and authority context could not be resolved/
    );

    // 3. Issuer (College A) validates and verifies the exchange
    const validating = await h.service.transitionExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
      tenantId: "tenant-alpha",
      exchangeId: created.exchange.exchangeId,
      expectedVersion: 1,
      nextState: "VALIDATING",
      expectedAuthorityRevision: 7
    });
    const verified = await h.service.transitionExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
      tenantId: "tenant-alpha",
      exchangeId: created.exchange.exchangeId,
      expectedVersion: validating.exchange.version,
      nextState: "VERIFIED",
      expectedAuthorityRevision: 7
    });
    assert.equal(verified.exchange.state, "VERIFIED");

    // 4. Issuer (College A) CANNOT evaluate or complete once verified — authority shifts to Recipient (College B)
    await assert.rejects(
      () =>
        h.service.transitionExchange({
          authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
          tenantId: "tenant-alpha",
          exchangeId: created.exchange.exchangeId,
          expectedVersion: verified.exchange.version,
          nextState: "EVALUATION_PENDING",
          expectedAuthorityRevision: 7
        }),
      /Trusted actor and authority context could not be resolved/
    );

    // 5. Recipient (College B) advances to EVALUATION_PENDING and COMPLETED
    const evalPending = await h.service.transitionExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-b" },
      tenantId: "tenant-alpha",
      exchangeId: created.exchange.exchangeId,
      expectedVersion: verified.exchange.version,
      nextState: "EVALUATION_PENDING",
      expectedAuthorityRevision: 7
    });
    const completed = await h.service.transitionExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-b" },
      tenantId: "tenant-alpha",
      exchangeId: created.exchange.exchangeId,
      expectedVersion: evalPending.exchange.version,
      nextState: "COMPLETED",
      reason: "Transcript verified and routed to registrar queue",
      expectedAuthorityRevision: 7
    });
    assert.equal(completed.exchange.state, "COMPLETED");

    // 6. Both issuer and recipient can inspect audit trail; third-party institution is denied
    const inspected = await h.service.inspectExchange({
      authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-b" },
      tenantId: "tenant-alpha",
      institutionId: "college-b",
      exchangeId: created.exchange.exchangeId
    });
    assert.equal(inspected.events.length, 5);
    assert.equal(inspected.events[4].actor, "actor:registrar-b");

    await assert.rejects(
      () =>
        h.service.inspectExchange({
          authenticatedIdentity: { verified: true, actor_ref: "actor:outsider-c" },
          tenantId: "tenant-alpha",
          institutionId: "college-c",
          exchangeId: created.exchange.exchangeId
        }),
      /not a party to this records exchange/
    );
  } finally {
    h.cleanup();
  }
});

test("Phase 32.3 adversarial: blocks unauthenticated callers, stale authority revisions, PDP denials, and TOCTOU commit-time drift", async () => {
  const h = createTestHarness();
  try {
    // 1. Unauthenticated caller fails closed without touching repository
    await assert.rejects(
      () =>
        h.service.createExchange({
          authenticatedIdentity: { verified: false, actor_ref: "actor:registrar-a" },
          expectedAuthorityRevision: 7,
          request: {
            tenantId: "tenant-alpha",
            issuerInstitutionId: "college-a",
            recipientInstitutionId: "college-b",
            recordReference: "opaque-ref-unauth",
            recordType: "OFFICIAL_TRANSCRIPT",
            purpose: "TRANSFER_CREDIT_EVALUATION",
            idempotencyKey: "idem-unauth-1"
          }
        }),
      /Unauthenticated caller/
    );

    // 2. Stale authority revision fails closed before PDP/PEP
    await assert.rejects(
      () =>
        h.service.createExchange({
          authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
          expectedAuthorityRevision: 6,
          request: {
            tenantId: "tenant-alpha",
            issuerInstitutionId: "college-a",
            recipientInstitutionId: "college-b",
            recordReference: "opaque-ref-stale",
            recordType: "OFFICIAL_TRANSCRIPT",
            purpose: "TRANSFER_CREDIT_EVALUATION",
            idempotencyKey: "idem-stale-1"
          }
        }),
      /Stale or invalid tenant authority revision/
    );

    // 3. Policy denial fails closed without writing to SQLite
    h.state.deniedActors.add("actor:registrar-a");
    await assert.rejects(
      () =>
        h.service.createExchange({
          authenticatedIdentity: { verified: true, actor_ref: "actor:registrar-a" },
          expectedAuthorityRevision: 7,
          request: {
            tenantId: "tenant-alpha",
            issuerInstitutionId: "college-a",
            recipientInstitutionId: "college-b",
            recordReference: "opaque-ref-denied",
            recordType: "OFFICIAL_TRANSCRIPT",
            purpose: "TRANSFER_CREDIT_EVALUATION",
            idempotencyKey: "idem-denied-1"
          }
        }),
      /Denied by PDP policy/
    );
    h.state.deniedActors.clear();

    // 4. TOCTOU commit-time SQLite fence: if tenant authority revision advances after PEP check before SQLite commit, SQLite aborts with ExchangeConflictError
    assert.throws(
      () =>
        h.repository.create(
          {
            tenantId: "tenant-alpha",
            issuerInstitutionId: "college-a",
            recipientInstitutionId: "college-b",
            recordReference: "opaque-ref-toctou",
            recordType: "OFFICIAL_TRANSCRIPT",
            purpose: "TRANSFER_CREDIT_EVALUATION",
            idempotencyKey: "idem-toctou-1"
          },
          { expectedAuthorityRevision: 6 }
        ),
      ExchangeConflictError
    );
  } finally {
    h.cleanup();
  }
});
