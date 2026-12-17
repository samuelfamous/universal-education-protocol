import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createAiDataGovernance,
  createExtensionGovernanceSlice,
  createWave3AiAndIntegrationsSlice,
} from "../../src/domain/index.mjs";

// Item 80: AI governance (OM-D07) and integration and extension records
// (OM-D13) set their times on the server but silently ignored a caller's
// time. Caller times are now refused by name and nothing is written.

const digest = (t) => `sha256:${createHash("sha256").update(t).digest("hex")}`;
const permit = { authorization: { async authorizeOperation({ action }) { return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` }; } } };
const backdated = "2020-01-01T00:00:00.000Z";
const refused = (field) => new RegExp(`CALLER_TIMESTAMP_REFUSED: ${field.replace(".", "\\.")}`);

test("AI system, version and purpose records refuse a caller's time", async () => {
  const gov = createAiDataGovernance({ sharedServices: permit });
  const lead = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:ai-lead" };
  const system = { system_ref: "ai:tutor", provider_ref: "provider:example", description: "Tutor" };
  await assert.rejects(gov.registerAiSystem({ context: lead, system: { ...system, registered_at: backdated } }), refused("system.registered_at"));
  await gov.registerAiSystem({ context: lead, system });
  const version = { model_id: "tutor-model", model_version: "1.0.0", configuration_profile_ref: "profile:standard", risk_tier: "TEST_TIER", change_summary: "First." };
  await assert.rejects(gov.proposeAiSystemVersion({ context: lead, systemRef: "ai:tutor", version: { ...version, proposed_at: backdated } }), refused("version.proposed_at"));
  const first = await gov.proposeAiSystemVersion({ context: lead, systemRef: "ai:tutor", version });
  assert.equal(first.version_no, 1);
  const purpose = { purpose_id: "practice", description: "Practice", use_case: "PRACTICE", lawful_basis: "PUBLIC_TASK", risk_tier: "TEST_TIER", data_category: "RESULTS", allowed_fields: ["score"], ai_systems: ["ai:tutor"] };
  await assert.rejects(gov.proposeAiPurpose({ context: lead, purpose: { ...purpose, decided_at: backdated } }), refused("purpose.decided_at"));
  await gov.proposeAiPurpose({ context: lead, purpose });
});

test("connector, exchange and AI interaction records refuse a caller's time", async () => {
  const w3 = createWave3AiAndIntegrationsSlice({ sharedServices: permit });
  const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:integration-admin" };
  const connector = { connector_id: "sis-1", vendor_ref: "vendor:open-sis", connector_type: "SIS_ADAPTER", scope_digest: digest("scope"), contract_id: "uep-sis-sync", contract_versions: ["1.0.0"], credential_ref: "secret-store:sis-1" };
  await assert.rejects(w3.registerExternalConnector({ context: ctx, connector: { ...connector, registered_at: backdated } }), refused("connector.registered_at"));
  assert.equal(await w3.getExternalConnector({ context: ctx, connectorId: "sis-1" }), null);
  await w3.registerExternalConnector({ context: ctx, connector });
  const exchange = { connector_id: "sis-1", exchange_id: "x1", direction: "OUTBOUND", payload_digest: digest("b"), contract_version: "1.0.0", source_system_ref: "omnied:records" };
  await assert.rejects(w3.recordConnectorExchange({ context: ctx, exchange: { ...exchange, recorded_at: backdated } }), refused("exchange.recorded_at"));
  await w3.recordConnectorExchange({ context: ctx, exchange });
  await assert.rejects(
    w3.recordAiInteraction({ context: ctx, interaction: { session_id: "s1", prompt_digest: digest("p"), logged_at: backdated } }),
    refused("interaction.logged_at")
  );
});

test("an extension submission refuses a caller's time", async () => {
  const slice = createExtensionGovernanceSlice({ sharedServices: permit });
  await assert.rejects(
    slice.submitExtensionVersion({ context: { tenant_id: "t1", actor_ref: "dev:acme" }, extension: { extension_id: "e1", version: "1.0.0", submitted_at: backdated } }),
    refused("extension.submitted_at")
  );
});
