import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createProcessorRegister, createWave3AiAndIntegrationsSlice } from "../../src/domain/index.mjs";

// Item 82: item 54 checked AI providers against the processor register, but
// connector vendors were not checked (item 54, criterion 6). An outbound
// exchange sends data to the vendor, so when the register is given the
// exchange names its data category and the vendor must be an approved
// processor for it, before and after authorization.

const digest = (t) => `sha256:${createHash("sha256").update(t).digest("hex")}`;
const as = (actor_ref) => ({ tenant_id: "t1", institution_id: "i1", actor_ref });
const lead = as("staff:privacy-lead");
const dpo = as("staff:dpo");
const admin = as("staff:integration-admin");
let clock = Date.parse("2027-03-01T00:00:00Z");
// Test values only, standing in for the institution's processor decisions.
const vendor = (extra = {}) => ({
  processor_ref: "vendor:open-sis", legal_name: "Open SIS (test)", services: ["student information sync"],
  data_categories: ["RESULTS"], processing_locations: ["jurisdiction:test-a"], agreement_ref: "dpa:test-sis",
  sub_processors: ["hosting:test"], security_assessment_ref: "assessment:test-sis", review_by: "2027-09-01T00:00:00Z", ...extra,
});
const connector = {
  connector_id: "sis-1", vendor_ref: "vendor:open-sis", connector_type: "SIS_ADAPTER", scope_digest: digest("scope"),
  contract_id: "uep-sis-sync", contract_versions: ["1.0.0"], credential_ref: "secret-store:sis-1",
};
const out = (id, extra = {}) => ({
  connector_id: "sis-1", exchange_id: id, direction: "OUTBOUND", payload_digest: digest(id),
  contract_version: "1.0.0", source_system_ref: "omnied:records", data_category: "RESULTS", ...extra,
});

async function world({ approve = true, onAuthorize = null } = {}) {
  clock = Date.parse("2027-03-01T00:00:00Z");
  const permit = { authorization: { async authorizeOperation(req) { if (onAuthorize) await onAuthorize(req); return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${req.action}` }; } } };
  const register = createProcessorRegister({ sharedServices: permit, now: () => clock });
  if (approve) {
    const p = await register.proposeProcessor({ context: lead, processor: vendor() });
    await register.decideProcessor({ context: dpo, processorRef: "vendor:open-sis", revision: p.revision, approve: true, note: "Agreement reviewed." });
  }
  const w3 = createWave3AiAndIntegrationsSlice({ sharedServices: permit, processorRegister: register });
  await w3.registerExternalConnector({ context: admin, connector });
  return { register, w3 };
}

test("an outbound exchange to an unapproved vendor is refused and not recorded", async () => {
  const { w3 } = await world({ approve: false });
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x1") }), /PROCESSOR_NOT_APPROVED/);
  assert.equal((await w3.listExchangesNeedingReconciliation({ context: admin, connectorId: "sis-1" })).length, 0);
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x1") }), /PROCESSOR_NOT_APPROVED/);
});

test("an approved vendor receives only its approved categories, and the category is recorded", async () => {
  const { w3 } = await world();
  const ok = await w3.recordConnectorExchange({ context: admin, exchange: out("x1") });
  assert.equal(ok.data_category, "RESULTS");
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x2", { data_category: "ATTENDANCE" }) }), /PROCESSOR_CATEGORY_NOT_APPROVED/);
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x3", { data_category: undefined }) }), /INVALID_FIELD: exchange\.data_category/);
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x1", { data_category: "ATTENDANCE" }) }), /PROCESSOR_CATEGORY_NOT_APPROVED|CONNECTOR_EXCHANGE_ID_CONFLICT/);
});

test("an overdue vendor review stops outbound exchanges", async () => {
  const { w3 } = await world();
  clock = Date.parse("2027-10-01T00:00:00Z");
  await assert.rejects(w3.recordConnectorExchange({ context: admin, exchange: out("x1") }), /PROCESSOR_REVIEW_OVERDUE/);
});

test("a vendor suspended while the exchange is authorized is refused", async () => {
  let register;
  let armed = false;
  const built = await world({
    onAuthorize: async (req) => {
      if (armed && req.action === "integrations.record_connector_exchange") {
        armed = false;
        await register.suspendProcessor({ context: dpo, processorRef: "vendor:open-sis", reason: "Breach reported." });
      }
    },
  });
  register = built.register;
  armed = true;
  await assert.rejects(built.w3.recordConnectorExchange({ context: admin, exchange: out("x1") }), /PROCESSOR_SUSPENDED/);
});

test("inbound exchanges send nothing to the vendor and are not checked", async () => {
  const { w3 } = await world({ approve: false });
  const inbound = await w3.recordConnectorExchange({ context: admin, exchange: out("in-1", { direction: "INBOUND", data_category: undefined }) });
  assert.equal(inbound.direction, "INBOUND");
});

test("without a register, exchanges behave as before", async () => {
  const permit = { authorization: { async authorizeOperation({ action }) { return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` }; } } };
  const w3 = createWave3AiAndIntegrationsSlice({ sharedServices: permit });
  await w3.registerExternalConnector({ context: admin, connector });
  const ok = await w3.recordConnectorExchange({ context: admin, exchange: out("x1", { data_category: undefined }) });
  assert.equal(ok.data_category, null);
});
