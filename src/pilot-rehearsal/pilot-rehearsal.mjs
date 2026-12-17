// End-to-end pilot rehearsal with test stand-in values (item 85).
//
// Runs the governance paths that wait for a pilot institution, using the
// stand-ins from stand-in-values.mjs: offline classifications for the three
// candidate workflows, a reliability profile and objectives for safeguarding
// and child release, a checkpoint held by a stand-in outside party, and the
// pilot jurisdiction. The report is always classified REHEARSAL_NOT_EVIDENCE.

import { createHash } from "node:crypto";
import { createOmniEdDomainCatalog } from "../domain/index.mjs";
import { createOfflineCapabilityClassification, workflowsFromCatalog } from "../offline/offline-capability-classification.mjs";
import { createReliabilityObjectives } from "../runtime/reliability-objectives.mjs";
import { createEvidenceCheckpointService } from "../security/evidence-checkpoints.mjs";
import { createCrossBorderTransferControls } from "../domain/cross-border-transfer-controls.mjs";
import { STAND_IN_BANNER, REHEARSAL_CLASSIFICATION, assertStandInsAllowed, createStandInAnchor, loadPilotValues } from "./stand-in-values.mjs";

const permit = { authorization: { async authorizeOperation({ action }) { return { permitted: true, decision: "PERMIT", evidence_ref: `rehearsal:ev/${action}` }; } } };

export async function runPilotRehearsal({ env = process.env } = {}) {
  assertStandInsAllowed(env);
  const v = loadPilotValues({ env });
  const as = (role) => ({ tenant_id: v.tenant_id, institution_id: v.institution_id, actor_ref: v.people[role], actor_type: "HUMAN" });
  const steps = [];

  // Offline classifications for the three candidates, each approved by a
  // second person for the responsible domain.
  const offline = createOfflineCapabilityClassification({ workflows: workflowsFromCatalog(createOmniEdDomainCatalog()), sharedServices: permit });
  for (const [i, c] of v.offline_candidates.entries()) {
    const proposalId = `rehearsal-offline-${i + 1}`;
    await offline.proposeClassification({
      context: as(c.owner), proposalId, domainId: c.domain_id, workflow: c.workflow, classification: c.classification,
      evidence: {
        responsible_domain: c.domain_id,
        record_owner_institution_id: v.institution_id,
        permitted_local_actions: [`capture ${c.workflow}`],
        prohibited_actions: ["finalize without server acceptance"],
        cacheable_data: ["stand-in roster"],
        failure_behavior: "Stand-in: keep the capture pending and show it as not accepted.",
        expiry_and_revocation_behavior: "Stand-in: refuse new captures when the grant ends.",
        recovery_behavior: "Stand-in: resubmit from the local journal.",
        reconciliation_authority: `${c.domain_id} (stand-in)`,
        safeguarding_requirements: "Stand-in: concerns escalate online as soon as possible.",
        retention_ref: "retention:not-declared",
        grant_requirement_ref: "rehearsal:grant-requirement/offline-capture",
        freshness_policy_ref: "rehearsal:freshness-policy/stand-in",
      },
    });
    await offline.decideClassification({ context: as(c.owner === "registrar" ? "attendance_lead" : "registrar"), proposalId, approve: true, note: "Stand-in approval for rehearsal only." });
    const withoutGrant = offline.decideExecution({ tenantId: v.tenant_id, domainId: c.domain_id, workflow: c.workflow, mode: "OFFLINE" });
    const grant = {
      grant_id: `rehearsal-grant-${i + 1}`, verified: true, revoked: false, tenant_id: v.tenant_id, domain_id: c.domain_id,
      workflows: [c.workflow], grant_requirement_ref: "rehearsal:grant-requirement/offline-capture",
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const withGrant = offline.decideExecution({ tenantId: v.tenant_id, domainId: c.domain_id, workflow: c.workflow, mode: "OFFLINE", grant });
    steps.push({
      step: `offline:${c.domain_id}/${c.workflow}`, classification: c.classification,
      without_grant: withoutGrant.permitted ? "PERMITTED" : withoutGrant.reason,
      with_stand_in_grant: withGrant.permitted ? "PERMITTED" : withGrant.reason,
    });
  }
  const unlisted = offline.decideExecution({ tenantId: v.tenant_id, domainId: "finance_and_bursary", workflow: "record_fee_receipt", mode: "OFFLINE" });
  steps.push({ step: "offline:unlisted-workflow-stays-online", offline_decision: unlisted.permitted ? "PERMITTED" : unlisted.reason });

  // Reliability profile and objectives in the strictest stand-in tier.
  const rel = createReliabilityObjectives({ sharedServices: permit });
  const r = v.reliability;
  await rel.proposeServiceProfile({ context: as("service_owner"), profile: {
    service_id: r.service_id, criticality: r.criticality, service_boundary: "Safeguarding and child release (stand-in)",
    operating_window: "School days (stand-in)", dependencies: ["authorization", "sqlite"], data_classes: [r.data_class],
    slis: [{ name: r.sli, good_event: "Command committed and authorized (stand-in)", measurement_method: "Server outcome log (stand-in)" }],
    queues: [r.queue],
  } });
  await rel.decideServiceProfile({ context: as("reliability_lead"), serviceId: r.service_id, revision: 1, approve: true, note: "Stand-in approval for rehearsal only." });
  for (const o of r.objectives) {
    const p = await rel.proposeObjective({ context: as("service_owner"), serviceId: r.service_id, kind: o.kind, subject: o.subject, value: o.value, measurementMethod: "Stand-in method", evidenceRef: "rehearsal:evidence/none" });
    await rel.decideObjective({ context: as("reliability_lead"), serviceId: r.service_id, kind: o.kind, subject: o.subject, revision: p.revision, approve: true, note: "Stand-in approval for rehearsal only." });
    steps.push({ step: `reliability:${o.kind}/${o.subject}`, status: "APPROVED_STAND_IN" });
  }

  // A checkpoint held by the stand-in outside party.
  const head = createHash("sha256").update("rehearsal-chain-entry-1").digest("hex");
  const source = {
    async listEvidenceChainHeads() { return [{ chain_id: "rehearsal-chain", length: 1, head_hash: head, intact: true }]; },
    async evidenceHashAt() { return head; },
  };
  const anchor = createStandInAnchor({ env });
  const checkpoints = createEvidenceCheckpointService({ sources: [{ chain_class: "rehearsal", service: source }], anchor });
  const cp = await checkpoints.createCheckpoint({ context: as("security_lead"), checkpointId: "rehearsal-checkpoint-1" });
  const published = await checkpoints.publishCheckpoint({ checkpoint: cp });
  steps.push({ step: "checkpoint:publish", status: published.status, authority_ref: published.authority_ref, held_by_anchor: anchor.held().length });

  // The pilot jurisdiction.
  const xb = createCrossBorderTransferControls({ sharedServices: permit, institutionJurisdictions: { [v.institution_id]: v.jurisdiction.code } });
  const local = await xb.assessTransfer({ context: as("data_protection_officer"), transfer: { source_institution_id: v.institution_id, destination_jurisdiction: v.jurisdiction.code, recipient_ref: "rehearsal:recipient", purpose: "Stand-in transfer", data_categories: ["RESULTS"] } });
  const abroad = await xb.assessTransfer({ context: as("data_protection_officer"), transfer: { source_institution_id: v.institution_id, destination_jurisdiction: "REHEARSAL-JURISDICTION-B", recipient_ref: "rehearsal:recipient", purpose: "Stand-in transfer", data_categories: ["RESULTS"] } });
  steps.push({ step: "privacy:same-jurisdiction", decision: local.decision });
  steps.push({ step: "privacy:other-jurisdiction-without-authority", decision: abroad.decision });

  return Object.freeze({
    banner: STAND_IN_BANNER,
    classification: REHEARSAL_CLASSIFICATION,
    counts_as_evidence: false,
    counts_as_sign_off: false,
    values_used: "STAND_IN",
    threat_ratings_written_to_threat_model: false,
    steps: Object.freeze(steps.map((s) => Object.freeze(s))),
  });
}
