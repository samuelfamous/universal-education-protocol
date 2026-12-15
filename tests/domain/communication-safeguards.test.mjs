import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

async function build(options = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  return createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authorize,
    requireVerifiedIdentity: false,
    ...options,
  });
}

const actor = { actor_ref: "actor:teacher", tenant_id: "tenant-1", institution_id: "inst-a", roles: [] };
const send = (shared, extra = {}) =>
  shared.notifications.sendNotification({
    requesting_domain_id: "family_communication",
    actor_context: actor,
    recipient_ref: "guardian:1",
    template_code: "ATTENDANCE_ALERT",
    payload: { learner_ref: "learner:1" },
    ...extra,
  });

test("without a channel adapter a notification is QUEUED, never reported as delivered", async () => {
  const shared = await build();
  const msg = await send(shared);
  assert.equal(msg.delivery_status, "QUEUED");
  assert.equal(msg.recipient_scope, "UNVERIFIED");
  const audit = shared.audit.listAuditEntries({ tenant_id: "tenant-1" }).filter((e) => e.service_name === "notifications");
  assert.equal(audit.at(-1).outcome, "QUEUED");
});

test("a failed delivery is recorded as DELIVERY_FAILED and not retried", async () => {
  let attempts = 0;
  const shared = await build({ deliverNotification: async () => { attempts += 1; throw new Error("SMS gateway timeout"); } });
  const msg = await send(shared);
  assert.equal(msg.delivery_status, "DELIVERY_FAILED");
  assert.match(msg.delivery_error, /SMS gateway timeout/);
  assert.equal(msg.automatic_retry, false);
  assert.equal(attempts, 1);
  assert.equal(shared.notifications.listOutbox({ tenant_id: "tenant-1" }).length, 1);
});

test("a successful adapter hand-off is DELIVERED_TO_CHANNEL", async () => {
  const shared = await build({ deliverNotification: async () => {} });
  assert.equal((await send(shared)).delivery_status, "DELIVERED_TO_CHANNEL");
});

test("recipients outside the sender's tenant or institution are refused", async () => {
  const directory = {
    "guardian:1": { verified: true, tenant_id: "tenant-1", institution_id: "inst-a" },
    "guardian:other-inst": { verified: true, tenant_id: "tenant-1", institution_id: "inst-b" },
    "guardian:other-tenant": { verified: true, tenant_id: "tenant-2", institution_id: "inst-a" },
    "guardian:unverified": { verified: false, tenant_id: "tenant-1", institution_id: "inst-a" },
  };
  let delivered = 0;
  const shared = await build({
    resolveRecipient: async ({ recipient_ref }) => directory[recipient_ref] ?? null,
    deliverNotification: async () => { delivered += 1; },
  });
  const ok = await send(shared);
  assert.equal(ok.recipient_scope, "VERIFIED");
  for (const recipient_ref of ["guardian:other-inst", "guardian:other-tenant", "guardian:unverified", "guardian:unknown"]) {
    await assert.rejects(() => send(shared, { recipient_ref }), /RECIPIENT_OUT_OF_SCOPE/);
  }
  assert.equal(delivered, 1);
  const refused = shared.audit.listAuditEntries({ tenant_id: "tenant-1" }).filter((e) => e.outcome === "RECIPIENT_REFUSED");
  assert.equal(refused.length, 4);

  const throwing = await build({ resolveRecipient: async () => { throw new Error("directory down"); } });
  await assert.rejects(() => send(throwing), /RECIPIENT_OUT_OF_SCOPE/);
});

test("outbox can be reviewed per tenant", async () => {
  const shared = await build();
  await send(shared);
  await shared.notifications.sendNotification({
    requesting_domain_id: "family_communication",
    actor_context: { ...actor, tenant_id: "tenant-2" },
    recipient_ref: "guardian:9",
    template_code: "X",
  });
  assert.equal(shared.notifications.listOutbox({ tenant_id: "tenant-1" }).length, 1);
  assert.ok(shared.notifications.listOutbox({ tenant_id: "tenant-1" }).every((m) => m.tenant_id === "tenant-1"));
});
