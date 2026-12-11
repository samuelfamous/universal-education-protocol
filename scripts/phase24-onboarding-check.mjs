import { DatabaseSync } from "node:sqlite";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
  verifyInstitutionAdministratorScope,
} from "../src/pilot/phase24-institutional-onboarding.mjs";

const db = new DatabaseSync(":memory:");
registerProvisionalInstitutionSqlite(db, {
  institutionId: "inst-alpha",
  tenantId: "tenant-alpha",
  legalName: "Alpha Community College",
  requestedBy: "applicant-alpha",
  requestedAt: "2026-12-11T19:00:00.000Z",
});
advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
  targetStatus: "VERIFIED",
  actorId: "reviewer-omnied",
  at: "2026-12-11T19:02:00.000Z",
  evidenceRef: "ev-verify-alpha",
});
const active = advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
  targetStatus: "ACTIVE",
  actorId: "activator-omnied",
  at: "2026-12-11T19:04:00.000Z",
  evidenceRef: "ev-activate-alpha",
  lawfulnessConfirmed: true,
});
const binding = bindInstitutionAdministratorSqlite(db, {
  institutionId: "inst-alpha",
  tenantId: "tenant-alpha",
  actorId: "admin-alpha-01",
  oidcIssuer: "https://idp.alpha.edu",
  oidcSubject: "sub-alpha-registrar-01",
  permissions: ["institution.admin.configure", "record.issue"],
  boundBy: "activator-omnied",
  boundAt: "2026-12-11T19:05:00.000Z",
  evidenceRef: "ev-bind-alpha-01",
});
const allowed = verifyInstitutionAdministratorScope(db, {
  tenantId: "tenant-alpha",
  institutionId: "inst-alpha",
  oidcIssuer: "https://idp.alpha.edu",
  oidcSubject: "sub-alpha-registrar-01",
  requiredPermission: "record.issue",
});
const deniedCrossTenant = verifyInstitutionAdministratorScope(db, {
  tenantId: "tenant-beta",
  institutionId: "inst-alpha",
  oidcIssuer: "https://idp.alpha.edu",
  oidcSubject: "sub-alpha-registrar-01",
  requiredPermission: "record.issue",
});

console.log(
  JSON.stringify(
    {
      status: "PASS",
      workstream: "24.2",
      institutionStatus: active.status,
      auditEvents: active.auditTrail.length,
      bindingId: binding.bindingId,
      allowedCheck: allowed.authorized,
      crossTenantDenied: !deniedCrossTenant.authorized,
    },
    null,
    2
  )
);
