import { createHostPlatformDeviceKeyProvider, generateDeviceValidationRecord, verifyDeviceValidationRecord } from "../src/offline/index.mjs";

const record = generateDeviceValidationRecord({
  device_id: process.env.UEP_DEVICE_ID ?? "device-phase35-01",
  tenant_id: process.env.UEP_TENANT_ID ?? "tenant-ng-01",
  institution_id: process.env.UEP_INSTITUTION_ID ?? "inst-lagos-01",
  platform: process.platform,
  providerCapabilities: createHostPlatformDeviceKeyProvider({
    tenant_id: process.env.UEP_TENANT_ID ?? "tenant-ng-01",
    institution_id: process.env.UEP_INSTITUTION_ID ?? "inst-lagos-01",
    device_id: process.env.UEP_DEVICE_ID ?? "device-phase35-01"
  }).getCapabilities(),
  lifecycleChecksPassed: true,
  storageBoundaryPassed: true,
  lowDataSimulationPassed: true,
  safeguardingReadinessPassed: true
});

const verification = verifyDeviceValidationRecord(record);
console.log(JSON.stringify({ record, verification }, null, 2));
if (!verification.valid) {
  process.exitCode = 1;
}
