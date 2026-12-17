import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWave3AiAndIntegrationsSlice, CONNECTOR_EXCHANGE_STATUS as S } from "../../src/domain/index.mjs";

// Stage 7.13 (item 31): contract versioning, credential handling, provenance,
// idempotency and failure reconciliation for connector exchanges.

const digest = (t) => `sha256:${createHash("sha256").update(t).digest("hex")}`;
function build({ deny = new Set(), dbPath = ":memory:" } = {}) {
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        return deny.has(action) ? { permitted: false, decision: "DENY", reason: "denied" } : { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  return createWave3AiAndIntegrationsSlice({ dbPath, sharedServices });
}

const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:integration-admin" };
const connector = {
  connector_id: "sis-1",
  vendor_ref: "vendor:open-sis",
  connector_type: "SIS_ADAPTER",
  scope_digest: digest("scope:records.read"),
  contract_id: "uep-sis-sync",
  contract_versions: ["1.0.0", "1.1.0"],
  credential_ref: "secret-store:sis-1",
};
const out = (id, extra = {}) => ({
  connector_id: "sis-1", exchange_id: id, direction: "OUTBOUND", payload_digest: digest("batch-1"),
  contract_version: "1.1.0", source_system_ref: "omnied:records", ...extra,
});

test("connectors declare their contract versions and never hold raw credentials", async () => {
  const slice = build();
  await assert.rejects(slice.registerExternalConnector({ context: ctx, connector: { ...connector, api_key: "sk-live-123" } }), /CONNECTOR_SECRET_FORBIDDEN: api_key/);
  await assert.rejects(slice.registerExternalConnector({ context: ctx, connector: { ...connector, settings: { client_secret: "x" } } }), /CONNECTOR_SECRET_FORBIDDEN: settings.client_secret/);
  await assert.rejects(slice.registerExternalConnector({ context: ctx, connector: { ...connector, contract_versions: [] } }), /INVALID_FIELD/);
  await assert.rejects(slice.registerExternalConnector({ context: ctx, connector: { ...connector, contract_versions: ["v1"] } }), /INVALID_FIELD/);
  await assert.rejects(slice.registerExternalConnector({ context: ctx, connector: { ...connector, scope_digest: "sha256:scope" } }), /INVALID_FIELD/);
  const c = await slice.registerExternalConnector({ context: ctx, connector });
  assert.deepEqual([...c.contract_versions], ["1.0.0", "1.1.0"]);
  assert.equal(c.credential_ref, "secret-store:sis-1");
});

test("exchanges need a supported contract version, a real digest and their source", async () => {
  const slice = build();
  await slice.registerExternalConnector({ context: ctx, connector });
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1", { contract_version: "2.0.0" }) }), /CONNECTOR_CONTRACT_VERSION_UNSUPPORTED/);
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1", { payload_digest: "sha256:batch" }) }), /INVALID_FIELD/);
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1", { source_system_ref: "" }) }), /INVALID_FIELD/);
  const { exchange_id, ...noKey } = out("x1");
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: noKey }), /INVALID_FIELD: exchange.exchange_id/, "an idempotency key is required");
  const inbound = await slice.recordConnectorExchange({ context: ctx, exchange: out("in-1", { direction: "INBOUND", source_system_ref: "vendor:open-sis" }) });
  assert.equal(inbound.status, S.RECEIVED);
  const sent = await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  assert.equal(sent.status, S.PENDING_CONFIRMATION, "sending is not delivery");
});

test("the same exchange replays, and a reused key with different content is refused", async () => {
  const slice = build();
  await slice.registerExternalConnector({ context: ctx, connector });
  await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  const again = await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  assert.equal(again.replayed, true);
  await assert.rejects(
    slice.recordConnectorExchange({ context: ctx, exchange: out("x1", { payload_digest: digest("batch-2") }) }),
    /CONNECTOR_EXCHANGE_ID_CONFLICT/
  );
});

test("outcomes are recorded once; unknown outcomes need a person to reconcile them", async () => {
  const slice = build();
  await slice.registerExternalConnector({ context: ctx, connector });
  await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  await slice.recordConnectorExchange({ context: ctx, exchange: out("x2", { payload_digest: digest("batch-2") }) });
  const pending = await slice.listExchangesNeedingReconciliation({ context: ctx, connectorId: "sis-1" });
  assert.deepEqual(pending.map((e) => e.exchange_id), ["x1", "x2"]);

  await slice.recordExchangeOutcome({ context: ctx, exchangeId: "x1", outcome: "DELIVERED", remoteRef: "sis-ack-77" });
  const replay = await slice.recordExchangeOutcome({ context: ctx, exchangeId: "x1", outcome: "DELIVERED", remoteRef: "sis-ack-77" });
  assert.equal(replay.replayed, true);
  await assert.rejects(slice.recordExchangeOutcome({ context: ctx, exchangeId: "x1", outcome: "FAILED" }), /CONNECTOR_EXCHANGE_OUTCOME_FINAL/);

  await slice.recordExchangeOutcome({ context: ctx, exchangeId: "x2", outcome: "UNKNOWN", detail: "timeout after send" });
  assert.deepEqual((await slice.listExchangesNeedingReconciliation({ context: ctx, connectorId: "sis-1" })).map((e) => e.exchange_id), ["x2"]);
  await assert.rejects(slice.reconcileConnectorExchange({ context: { ...ctx, actor_ref: "bot:sync" }, exchangeId: "x2", delivered: false, evidenceRef: "e", note: "n" }), /CONNECTOR_RECONCILIATION_HUMAN_REQUIRED/);
  await assert.rejects(slice.reconcileConnectorExchange({ context: ctx, exchangeId: "x2", delivered: false, evidenceRef: "", note: "n" }), /INVALID_FIELD/);
  await assert.rejects(slice.reconcileConnectorExchange({ context: ctx, exchangeId: "x1", delivered: true, evidenceRef: "e", note: "n" }), /CONNECTOR_RECONCILIATION_NOT_NEEDED/);
  const settled = await slice.reconcileConnectorExchange({ context: ctx, exchangeId: "x2", delivered: false, evidenceRef: "sis-import-log-2027-01-05", note: "Batch absent from SIS import log." });
  assert.equal(settled.status, S.RECONCILED_NOT_DELIVERED);
  const events = await slice.listConnectorExchangeEvents({ context: ctx, exchangeId: "x2" });
  assert.deepEqual(events.map((e) => e.to_status), ["PENDING_CONFIRMATION", "UNKNOWN", "RECONCILED_NOT_DELIVERED"]);
});

test("no blind retries: a retry needs a failed or reconciled-undelivered original with the same content", async () => {
  const slice = build();
  await slice.registerExternalConnector({ context: ctx, connector });
  await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1-retry", { retry_of: "x1" }) }), /CONNECTOR_RETRY_NOT_PERMITTED/, "pending is not failed");
  await slice.recordExchangeOutcome({ context: ctx, exchangeId: "x1", outcome: "UNKNOWN" });
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1-retry", { retry_of: "x1" }) }), /CONNECTOR_RETRY_NOT_PERMITTED/, "unknown must be reconciled first");
  await slice.reconcileConnectorExchange({ context: ctx, exchangeId: "x1", delivered: false, evidenceRef: "log", note: "Not received." });
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1-retry", { retry_of: "x1", payload_digest: digest("other") }) }), /CONNECTOR_RETRY_NOT_PERMITTED/);
  const retry = await slice.recordConnectorExchange({ context: ctx, exchange: out("x1-retry", { retry_of: "x1" }) });
  assert.equal(retry.retry_of, "x1");
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x1-retry-2", { retry_of: "x1" }) }), /already retried as x1-retry/);

  await slice.recordConnectorExchange({ context: ctx, exchange: out("x3", { payload_digest: digest("b3") }) });
  await slice.recordExchangeOutcome({ context: ctx, exchangeId: "x3", outcome: "DELIVERED" });
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x3-retry", { retry_of: "x3", payload_digest: digest("b3") }) }), /CONNECTOR_RETRY_NOT_PERMITTED/, "a delivered exchange is never resent");
});

test("older connectors without a contract are refused, and exchange events are append-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-int-"));
  const dbPath = path.join(dir, "w3.sqlite");
  const slice = build({ dbPath });
  await slice.registerExternalConnector({ context: ctx, connector });
  await slice.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  const db = new DatabaseSync(dbPath);
  db.exec(`INSERT INTO external_connectors (tenant_id, institution_id, connector_id, vendor_ref, connector_type, scope_digest, status, registered_by, registered_at, updated_at)
    VALUES ('t1', 'i1', 'legacy', 'v', 'SIS_ADAPTER', 'sha256:x', 'ACTIVE', 'a', '2026-01-01', '2026-01-01')`);
  assert.throws(() => db.exec("DELETE FROM connector_exchange_events"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("UPDATE connector_exchange_events SET to_status = 'DELIVERED'"), /APPEND_ONLY_VIOLATION/);
  db.close();
  await assert.rejects(slice.recordConnectorExchange({ context: ctx, exchange: out("x9", { connector_id: "legacy" }) }), /CONNECTOR_CONTRACT_UNDECLARED/);

  const denied = build({ deny: new Set(["integrations.reconcile_exchange"]) });
  await denied.registerExternalConnector({ context: ctx, connector });
  await denied.recordConnectorExchange({ context: ctx, exchange: out("x1") });
  await denied.recordExchangeOutcome({ context: ctx, exchangeId: "x1", outcome: "UNKNOWN" });
  await assert.rejects(denied.reconcileConnectorExchange({ context: ctx, exchangeId: "x1", delivered: true, evidenceRef: "e", note: "n" }), /UEP_AUTHORIZATION_DENIED/);
});
