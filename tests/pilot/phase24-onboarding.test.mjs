import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
  verifyInstitutionAdministratorScope,
} from "../../src/pilot/phase24-institutional-onboarding.mjs";

describe("Phase 24.2 SQLite institutional onboarding & administrator binding", () => {
  it("completes auditable onboarding and enforces scoped OIDC administrator binding", () => {
    const db = new DatabaseSync(":memory:");

    const provisional = registerProvisionalInstitutionSqlite(db, {
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      legalName: "Alpha Community College",
      requestedBy: "applicant-01",
      requestedAt: "2026-12-11T19:00:00.000Z",
    });
    assert.equal(provisional.trusted, false);

    // Cannot bind admin before ACTIVE
    assert.throws(() =>
      bindInstitutionAdministratorSqlite(db, {
        institutionId: "inst-alpha",
        tenantId: "tenant-alpha",
        actorId: "admin-01",
        oidcIssuer: "https://idp.alpha.edu",
        oidcSubject: "sub-01",
        permissions: ["record.issue"],
        boundBy: "activator-01",
        boundAt: "2026-12-11T19:01:00.000Z",
        evidenceRef: "ev-bind-fail",
      })
    );

    advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
      targetStatus: "VERIFIED",
      actorId: "reviewer-01",
      at: "2026-12-11T19:02:00.000Z",
      evidenceRef: "ev-verify-01",
    });
    const active = advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
      targetStatus: "ACTIVE",
      actorId: "activator-01",
      at: "2026-12-11T19:03:00.000Z",
      evidenceRef: "ev-active-01",
      lawfulnessConfirmed: true,
    });
    assert.equal(active.auditTrail.length, 3);

    bindInstitutionAdministratorSqlite(db, {
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      actorId: "admin-01",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-01",
      permissions: ["record.issue"],
      boundBy: "activator-01",
      boundAt: "2026-12-11T19:04:00.000Z",
      evidenceRef: "ev-bind-01",
    });

    const valid = verifyInstitutionAdministratorScope(db, {
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-01",
      requiredPermission: "record.issue",
    });
    assert.equal(valid.authorized, true);

    // Missing permission fails closed
    const wrongPerm = verifyInstitutionAdministratorScope(db, {
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-01",
      requiredPermission: "record.verify",
    });
    assert.equal(wrongPerm.authorized, false);

    // Suspending institution immediately revokes effective authorization
    advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
      targetStatus: "SUSPENDED",
      actorId: "operator-01",
      at: "2026-12-11T19:05:00.000Z",
      evidenceRef: "ev-suspend-01",
    });
    const afterSuspend = verifyInstitutionAdministratorScope(db, {
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-01",
      requiredPermission: "record.issue",
    });
    assert.equal(afterSuspend.authorized, false);
  });

  it("enforces append-only audit trail in SQLite", () => {
    const db = new DatabaseSync(":memory:");
    registerProvisionalInstitutionSqlite(db, {
      institutionId: "inst-beta",
      tenantId: "tenant-beta",
      legalName: "Beta Technical Institute",
      requestedBy: "applicant-beta",
      requestedAt: "2026-12-11T19:00:00.000Z",
    });
    assert.throws(() =>
      db.exec("UPDATE pilot_onboarding_audit SET action = 'TAMPERED'")
    );
    assert.throws(() =>
      db.exec("DELETE FROM pilot_onboarding_audit")
    );
  });
});
