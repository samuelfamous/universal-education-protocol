import test from "node:test";
import assert from "node:assert/strict";
import {
  DEVICE_REGISTRATION_STATE,
  isTerminalDeviceRegistrationState,
  createDeviceRegistrationService
} from "../../src/offline/device-registration-service.mjs";

const tenantId = "tenant-ng-01";
const instA = "inst-lagos-01";
const instB = "inst-abuja-02";
const deviceId = "device-kiosk-01";

test("enforces device lifecycle transitions, restricted mode, and prevents revoked/retired resurrection", () => {
  const service = createDeviceRegistrationService({
    nowFn: () => "2026-12-13T12:00:00Z"
  });

  // Starts UNREGISTERED
  assert.equal(
    service.getDeviceRegistration({ tenant_id: tenantId, device_id: deviceId }).state,
    DEVICE_REGISTRATION_STATE.UNREGISTERED
  );
  assert.throws(
    () =>
      service.assertDeviceAuthorized({
        tenant_id: tenantId,
        institution_id: instA,
        device_id: deviceId
      }),
    /UNREGISTERED/i
  );

  // PROVISIONING -> ACTIVE
  const prov = service.beginProvisioning({
    tenant_id: tenantId,
    institution_id: instA,
    device_id: deviceId,
    credential_key_id: "dev-key-v1",
    permitted_operations: ["lesson.progress.record", "attendance.record"],
    registration_evidence_ref: "ev-reg-001",
    actor_ref: "actor:admin-01"
  });
  assert.equal(prov.state, DEVICE_REGISTRATION_STATE.PROVISIONING);
  assert.equal(prov.credential_version, 1);

  const active = service.activateDevice({
    tenant_id: tenantId,
    device_id: deviceId,
    actor_ref: "actor:admin-01"
  });
  assert.equal(active.state, DEVICE_REGISTRATION_STATE.ACTIVE);

  // Authorized for permitted operation, blocked for unpermitted operation
  service.assertDeviceAuthorized({
    tenant_id: tenantId,
    institution_id: instA,
    device_id: deviceId,
    expected_credential_version: 1,
    required_operation: "attendance.record"
  });
  assert.throws(
    () =>
      service.assertDeviceAuthorized({
        tenant_id: tenantId,
        institution_id: instA,
        device_id: deviceId,
        required_operation: "child.handover.release"
      }),
    /not authorized for operation/i
  );

  // RESTRICTED blocks standard operations unless allow_restricted: true
  const restricted = service.restrictDevice({
    tenant_id: tenantId,
    device_id: deviceId,
    actor_ref: "actor:security-ops",
    reason: "Hardware keystore degraded; restricted mode only"
  });
  assert.equal(restricted.state, DEVICE_REGISTRATION_STATE.RESTRICTED);
  assert.throws(
    () =>
      service.assertDeviceAuthorized({
        tenant_id: tenantId,
        institution_id: instA,
        device_id: deviceId
      }),
    /RESTRICTED/i
  );
  service.assertDeviceAuthorized({
    tenant_id: tenantId,
    institution_id: instA,
    device_id: deviceId,
    allow_restricted: true
  });

  // REVOCATION_PENDING -> REVOKED (terminal)
  const pendingRev = service.initiateRevocation({
    tenant_id: tenantId,
    device_id: deviceId,
    actor_ref: "actor:admin-01",
    reason: "Tablet reported missing at campus gate"
  });
  assert.equal(pendingRev.state, DEVICE_REGISTRATION_STATE.REVOCATION_PENDING);

  const revoked = service.revokeDevice({
    tenant_id: tenantId,
    device_id: deviceId,
    actor_ref: "actor:admin-01",
    reason: "Confirmed stolen device",
    evidence_ref: "ev-rev-999"
  });
  assert.equal(revoked.state, DEVICE_REGISTRATION_STATE.REVOKED);
  assert.equal(isTerminalDeviceRegistrationState(revoked.state), true);

  // Cannot re-activate or reassign a REVOKED device
  assert.throws(
    () =>
      service.activateDevice({
        tenant_id: tenantId,
        device_id: deviceId,
        actor_ref: "actor:admin-01"
      }),
    /Illegal device registration transition/i
  );
  assert.throws(
    () =>
      service.reassignInstitution({
        tenant_id: tenantId,
        device_id: deviceId,
        new_institution_id: instB,
        new_credential_key_id: "dev-key-v2",
        permitted_operations: ["attendance.record"],
        reassignment_evidence_ref: "ev-reassign-1",
        actor_ref: "actor:admin-01"
      }),
    /Cannot reassign REVOKED device/i
  );
});

test("reassignment retires prior institution context, increments credential_version, and blocks old backup rollback", () => {
  const service = createDeviceRegistrationService({
    nowFn: () => "2026-12-13T13:00:00Z"
  });

  service.beginProvisioning({
    tenant_id: tenantId,
    institution_id: instA,
    device_id: "device-shared-02",
    credential_key_id: "k-inst-a-1",
    permitted_operations: ["lesson.progress.record"],
    registration_evidence_ref: "ev-reg-a",
    actor_ref: "actor:admin-01"
  });
  service.activateDevice({
    tenant_id: tenantId,
    device_id: "device-shared-02",
    actor_ref: "actor:admin-01"
  });

  // Reassign to Institution B
  const reassignedProv = service.reassignInstitution({
    tenant_id: tenantId,
    device_id: "device-shared-02",
    new_institution_id: instB,
    new_credential_key_id: "k-inst-b-1",
    permitted_operations: ["attendance.record"],
    reassignment_evidence_ref: "ev-reassign-ab",
    actor_ref: "actor:district-admin"
  });
  assert.equal(reassignedProv.institution_id, instB);
  assert.equal(reassignedProv.credential_version, 2);

  service.activateDevice({
    tenant_id: tenantId,
    device_id: "device-shared-02",
    actor_ref: "actor:district-admin"
  });

  // Old backup asserting Institution A or credential_version 1 fails closed
  assert.throws(
    () =>
      service.assertDeviceAuthorized({
        tenant_id: tenantId,
        institution_id: instA,
        device_id: "device-shared-02",
        expected_credential_version: 1
      }),
    /registered to institution inst-abuja-02/i
  );
  assert.throws(
    () =>
      service.assertDeviceAuthorized({
        tenant_id: tenantId,
        institution_id: instB,
        device_id: "device-shared-02",
        expected_credential_version: 1
      }),
    /credential_version mismatch/i
  );

  const audit = service.getAuditTrail({ tenant_id: tenantId, device_id: "device-shared-02" });
  assert.equal(audit.length, 5);
});
