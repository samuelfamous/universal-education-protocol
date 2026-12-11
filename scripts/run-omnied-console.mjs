#!/usr/bin/env node
import { RecordsExchangeService } from "../src/product/records-exchange-service.mjs";
import { createInstitutionalConsoleServer } from "../src/product/institutional-console-server.mjs";

const tokens = new Map([
  ["demo-onboarder-token", { actorId: "ops-onboarder@omnied.local", tenantId: "tenant-md-consortium", roles: ["INSTITUTION_ONBOARDER"] }],
  ["demo-governance-token", { actorId: "gov-auditor@omnied.local", tenantId: "tenant-md-consortium", roles: ["GOVERNANCE_VERIFIER"] }],
  ["demo-issuer-token", { actorId: "records-outbound@umbc-synth.edu", tenantId: "tenant-md-consortium", institutionId: "INST-UMBC-SYNTH", roles: ["ISSUER_OPERATOR"] }],
  ["demo-registrar-token", { actorId: "transfer-eval@ccbc-synth.edu", tenantId: "tenant-md-consortium", institutionId: "INST-CCBC-SYNTH", roles: ["REGISTRAR_REVIEWER"] }],
]);

const service = new RecordsExchangeService();
const onboarder = tokens.get("demo-onboarder-token");
const verifier = tokens.get("demo-governance-token");
const issuer = tokens.get("demo-issuer-token");
const registrar = tokens.get("demo-registrar-token");

service.registerInstitution({
  actor: onboarder,
  tenantId: "tenant-md-consortium",
  institutionId: "INST-UMBC-SYNTH",
  legalName: "UMBC (Synthetic Sandbox)",
  domain: "umbc-synth.edu",
  sisType: "PeopleSoft-Campus-Solutions",
  supportedChannels: ["PARCHMENT", "DIRECT_EMAIL"],
});
service.registerInstitution({
  actor: onboarder,
  tenantId: "tenant-md-consortium",
  institutionId: "INST-CCBC-SYNTH",
  legalName: "CCBC (Synthetic Sandbox)",
  domain: "ccbc-synth.edu",
  sisType: "Ellucian-Banner",
  supportedChannels: ["PARCHMENT", "DIRECT_EMAIL", "POSTAL_MAIL", "IN_PERSON_SEALED"],
});

service.verifyInstitution({ actor: verifier, tenantId: "tenant-md-consortium", institutionId: "INST-UMBC-SYNTH", verificationEvidenceRef: "GOV-VERIFY-001" });
service.verifyInstitution({ actor: verifier, tenantId: "tenant-md-consortium", institutionId: "INST-CCBC-SYNTH", verificationEvidenceRef: "GOV-VERIFY-002" });

service.establishTrustRelationship({
  actor: verifier,
  tenantId: "tenant-md-consortium",
  issuerInstitutionId: "INST-UMBC-SYNTH",
  recipientInstitutionId: "INST-CCBC-SYNTH",
  allowedRecordTypes: ["TRANSFER_TRANSCRIPT_METADATA", "ENROLLMENT_VERIFICATION"],
  governanceApprovalRef: "BILATERAL-TRUST-2026-01",
});

service.submitRecordExchange({
  actor: issuer,
  payload: {
    tenantId: "tenant-md-consortium",
    exchangeId: "EXC-2026-0001",
    issuerInstitutionId: "INST-UMBC-SYNTH",
    recipientInstitutionId: "INST-CCBC-SYNTH",
    syntheticLearnerToken: "SYNTH-LRN-1001",
    recordType: "TRANSFER_TRANSCRIPT_METADATA",
    intakeChannel: "PARCHMENT",
    provenanceRef: "JWS-SIG-991001",
    provenanceVerified: true,
    occurredAt: "2026-12-11T19:00:00Z",
    recordMetadata: { termCode: "2026FA", creditHoursAttempted: 15, courseCount: 5 },
  },
});
service.advanceLifecycle({ actor: registrar, tenantId: "tenant-md-consortium", exchangeId: "EXC-2026-0001", nextState: "MATCHED", evidenceRef: "SIS-MATCH-1001" });
service.advanceLifecycle({ actor: registrar, tenantId: "tenant-md-consortium", exchangeId: "EXC-2026-0001", nextState: "EVALUATION_REQUESTED", evidenceRef: "TES-REQ-1001" });
service.advanceLifecycle({ actor: registrar, tenantId: "tenant-md-consortium", exchangeId: "EXC-2026-0001", nextState: "RECONCILED", evidenceRef: "REG-RECON-1001" });

service.submitRecordExchange({
  actor: issuer,
  payload: {
    tenantId: "tenant-md-consortium",
    exchangeId: "EXC-2026-0002",
    issuerInstitutionId: "INST-UMBC-SYNTH",
    recipientInstitutionId: "INST-CCBC-SYNTH",
    syntheticLearnerToken: "SYNTH-LRN-1001",
    recordType: "TRANSFER_TRANSCRIPT_METADATA",
    intakeChannel: "DIRECT_EMAIL",
    provenanceRef: "JWS-SIG-991002",
    provenanceVerified: true,
    occurredAt: "2026-12-11T19:05:00Z",
    recordMetadata: { termCode: "2026FA", creditHoursAttempted: 15, courseCount: 5 },
  },
});

const port = Number(process.env.PORT || 4320);
const host = process.env.HOST || "127.0.0.1";
const { server } = createInstitutionalConsoleServer({
  service,
  resolveActorFromToken: (token) => tokens.get(token) || null,
});

server.listen(port, host, () => {
  console.log("OmniEd Institutional Console running at http://" + host + ":" + port + "/?token=demo-registrar-token");
});
