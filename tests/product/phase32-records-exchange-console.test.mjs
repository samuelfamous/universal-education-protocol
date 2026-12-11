import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RecordsExchangeService } from "../../src/product/records-exchange-service.mjs";
import { createInstitutionalConsoleServer } from "../../src/product/institutional-console-server.mjs";

function makeActors() {
  return {
    onboarder: { actorId: "onboarder@omnied.local", tenantId: "tenant-a", roles: ["INSTITUTION_ONBOARDER"] },
    verifier: { actorId: "verifier@omnied.local", tenantId: "tenant-a", roles: ["GOVERNANCE_VERIFIER"] },
    issuer: { actorId: "outbound@inst-a.edu", tenantId: "tenant-a", institutionId: "INST-A", roles: ["ISSUER_OPERATOR"] },
    registrar: { actorId: "registrar@inst-b.edu", tenantId: "tenant-a", institutionId: "INST-B", roles: ["REGISTRAR_REVIEWER"] },
    attackerTenantB: { actorId: "evil@tenant-b.edu", tenantId: "tenant-b", institutionId: "INST-B", roles: ["REGISTRAR_REVIEWER", "PLATFORM_ADMIN"] },
  };
}

function setupTrustedPair() {
  const service = new RecordsExchangeService();
  const actors = makeActors();
  service.registerInstitution({
    actor: actors.onboarder,
    tenantId: "tenant-a",
    institutionId: "INST-A",
    legalName: "Synthetic Sending College",
    domain: "inst-a.edu",
    sisType: "Banner",
    supportedChannels: ["PARCHMENT", "DIRECT_EMAIL"],
  });
  service.registerInstitution({
    actor: actors.onboarder,
    tenantId: "tenant-a",
    institutionId: "INST-B",
    legalName: "Synthetic Receiving College",
    domain: "inst-b.edu",
    sisType: "PeopleSoft",
    supportedChannels: ["PARCHMENT", "DIRECT_EMAIL", "POSTAL_MAIL"],
  });
  service.verifyInstitution({ actor: actors.verifier, tenantId: "tenant-a", institutionId: "INST-A", verificationEvidenceRef: "EV-1" });
  service.verifyInstitution({ actor: actors.verifier, tenantId: "tenant-a", institutionId: "INST-B", verificationEvidenceRef: "EV-2" });
  service.establishTrustRelationship({
    actor: actors.verifier,
    tenantId: "tenant-a",
    issuerInstitutionId: "INST-A",
    recipientInstitutionId: "INST-B",
    allowedRecordTypes: ["TRANSFER_TRANSCRIPT_METADATA"],
    governanceApprovalRef: "TRUST-EV-1",
  });
  return { service, actors };
}

describe("Phase 32 — OmniEd Institutional Console: Records Exchange & Reconciliation", () => {
  it("blocks institution self-approval and requires independent governance verification", () => {
    const service = new RecordsExchangeService();
    const dualRoleActor = {
      actorId: "self-approver@inst-a.edu",
      tenantId: "tenant-a",
      roles: ["INSTITUTION_ONBOARDER", "GOVERNANCE_VERIFIER"],
    };
    service.registerInstitution({
      actor: dualRoleActor,
      tenantId: "tenant-a",
      institutionId: "INST-SELF",
      legalName: "Self Approving College",
      domain: "self.edu",
      sisType: "Banner",
    });
    assert.throws(
      () => service.verifyInstitution({
        actor: dualRoleActor,
        tenantId: "tenant-a",
        institutionId: "INST-SELF",
        verificationEvidenceRef: "SELF-EV",
      }),
      /SELF_APPROVAL_FORBIDDEN/
    );
  });

  it("rejects real student PII fields and automatic academic credit decisions", () => {
    const { service, actors } = setupTrustedPair();
    assert.throws(
      () => service.submitRecordExchange({
        actor: actors.issuer,
        payload: {
          tenantId: "tenant-a",
          exchangeId: "EX-PII-1",
          issuerInstitutionId: "INST-A",
          recipientInstitutionId: "INST-B",
          syntheticLearnerToken: "SYNTH-001",
          recordType: "TRANSFER_TRANSCRIPT_METADATA",
          intakeChannel: "PARCHMENT",
          provenanceRef: "PROV-1",
          provenanceVerified: true,
          occurredAt: "2026-12-11T20:00:00Z",
          recordMetadata: { studentName: "Jane Doe", ssn: "123-45-6789" },
        },
      }),
      /PII_BOUNDARY_VIOLATION/
    );

    assert.throws(
      () => service.submitRecordExchange({
        actor: actors.issuer,
        payload: {
          tenantId: "tenant-a",
          exchangeId: "EX-ACAD-1",
          issuerInstitutionId: "INST-A",
          recipientInstitutionId: "INST-B",
          syntheticLearnerToken: "SYNTH-001",
          recordType: "TRANSFER_TRANSCRIPT_METADATA",
          intakeChannel: "PARCHMENT",
          provenanceRef: "PROV-1",
          provenanceVerified: true,
          academicDecisionMade: true,
          occurredAt: "2026-12-11T20:00:00Z",
          recordMetadata: { courseCount: 4 },
        },
      }),
      /GOVERNANCE_BOUNDARY_VIOLATION/
    );
  });

  it("completes end-to-end synthetic exchange, cross-channel duplicate quarantine, conflict detection, and exception resolution", () => {
    const { service, actors } = setupTrustedPair();

    const primary = service.submitRecordExchange({
      actor: actors.issuer,
      payload: {
        tenantId: "tenant-a",
        exchangeId: "EX-100",
        issuerInstitutionId: "INST-A",
        recipientInstitutionId: "INST-B",
        syntheticLearnerToken: "SYNTH-777",
        recordType: "TRANSFER_TRANSCRIPT_METADATA",
        intakeChannel: "PARCHMENT",
        provenanceRef: "PROV-100",
        provenanceVerified: true,
        occurredAt: "2026-12-11T20:00:00Z",
        recordMetadata: { term: "2026FA", credits: 12 },
      },
    });
    assert.equal(primary.state, "VALIDATED");

    service.advanceLifecycle({ actor: actors.registrar, tenantId: "tenant-a", exchangeId: "EX-100", nextState: "MATCHED", evidenceRef: "M-1" });
    service.advanceLifecycle({ actor: actors.registrar, tenantId: "tenant-a", exchangeId: "EX-100", nextState: "EVALUATION_REQUESTED", evidenceRef: "E-1" });
    const reconciled = service.advanceLifecycle({ actor: actors.registrar, tenantId: "tenant-a", exchangeId: "EX-100", nextState: "RECONCILED", evidenceRef: "R-1" });
    assert.equal(reconciled.state, "RECONCILED");

    const dup = service.submitRecordExchange({
      actor: actors.issuer,
      payload: {
        tenantId: "tenant-a",
        exchangeId: "EX-101",
        issuerInstitutionId: "INST-A",
        recipientInstitutionId: "INST-B",
        syntheticLearnerToken: "SYNTH-777",
        recordType: "TRANSFER_TRANSCRIPT_METADATA",
        intakeChannel: "DIRECT_EMAIL",
        provenanceRef: "PROV-101",
        provenanceVerified: true,
        occurredAt: "2026-12-11T20:05:00Z",
        recordMetadata: { term: "2026FA", credits: 12 },
      },
    });
    assert.equal(dup.state, "QUARANTINED");
    assert.ok(dup.exceptionId);

    assert.throws(
      () => service.advanceLifecycle({ actor: actors.registrar, tenantId: "tenant-a", exchangeId: "EX-101", nextState: "VALIDATED", evidenceRef: "EV-BLOCK" }),
      /OPEN_EXCEPTION_BLOCKS_TRANSITION/
    );

    const resolvedDup = service.resolveException({
      actor: actors.registrar,
      tenantId: "tenant-a",
      exceptionId: dup.exceptionId,
      resolutionAction: "LINKED_TO_BASELINE_EX-100",
      targetLifecycleState: "VALIDATED",
      evidenceRef: "RES-EV-101",
    });
    assert.equal(resolvedDup.state, "VALIDATED");

    const conflict = service.submitRecordExchange({
      actor: actors.issuer,
      payload: {
        tenantId: "tenant-a",
        exchangeId: "EX-102",
        issuerInstitutionId: "INST-A",
        recipientInstitutionId: "INST-B",
        syntheticLearnerToken: "SYNTH-777",
        recordType: "TRANSFER_TRANSCRIPT_METADATA",
        intakeChannel: "POSTAL_MAIL",
        provenanceRef: "PROV-102",
        provenanceVerified: true,
        occurredAt: "2026-12-11T20:10:00Z",
        recordMetadata: { term: "2026FA", credits: 18 },
      },
    });
    assert.equal(conflict.state, "CONFLICT_HOLD");

    assert.throws(
      () => service.getConsoleSnapshot({ actor: actors.attackerTenantB, tenantId: "tenant-a" }),
      /TENANT_ISOLATION_VIOLATION/
    );

    const snapshot = service.getConsoleSnapshot({ actor: actors.registrar, tenantId: "tenant-a" });
    assert.equal(snapshot.metrics.totalExchanges, 3);
    assert.equal(snapshot.metrics.reconciledCount, 1);
    assert.equal(snapshot.metrics.openExceptionsCount, 1);
  });

  it("serves authenticated Institutional Console UI and fail-closed JSON APIs over HTTP", async () => {
    const { service, actors } = setupTrustedPair();
    const tokenMap = new Map([["reg-tok", actors.registrar]]);
    const { server } = createInstitutionalConsoleServer({
      service,
      resolveActorFromToken: (tok) => tokenMap.get(tok) || null,
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const base = "http://127.0.0.1:" + port;

    try {
      const uiRes = await fetch(base + "/");
      assert.equal(uiRes.status, 200);
      const html = await uiRes.text();
      assert.match(html, /OmniEd Institutional Console/);

      const unauth = await fetch(base + "/api/console/snapshot");
      assert.equal(unauth.status, 401);

      const authRes = await fetch(base + "/api/console/snapshot", {
        headers: { Authorization: "Bearer reg-tok" },
      });
      assert.equal(authRes.status, 200);
      const snap = await authRes.json();
      assert.equal(snap.metrics.activeInstitutions, 2);
      assert.equal(snap.metrics.activeTrustLinks, 1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
