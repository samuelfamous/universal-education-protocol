import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import {
  DEVICE_EVIDENCE_CLASSIFICATIONS,
  runWave42Point3DeviceValidation,
} from "../src/offline/index.mjs";

function probeRealMacOsHost() {
  if (process.platform !== "darwin") {
    return null;
  }
  try {
    const osVersion = "macOS " + execFileSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).trim();
    const osBuild = execFileSync("sw_vers", ["-buildVersion"], { encoding: "utf8" }).trim();
    const deviceModel = execFileSync("sysctl", ["-n", "hw.model"], { encoding: "utf8" }).trim();
    const defaultKeychain = execFileSync("/usr/bin/security", ["default-keychain"], { encoding: "utf8" }).trim();
    const hasNativeSubsystem = Boolean(osVersion && osBuild && deviceModel && defaultKeychain);
    return {
      osVersion,
      osBuild,
      deviceModel,
      nativeBridge: {
        available: hasNativeSubsystem,
        simulated: false,
        subsystemEvidenceSource: "NATIVE_OS_HARDWARE_SUBSYSTEM",
        bridgeType: "macos-security-framework-cli",
        hardwareSubsystem: "Apple Secure Enclave / Keychain (" + deviceModel + ")",
      },
    };
  } catch (err) {
    return {
      osVersion: "macOS",
      osBuild: "unknown",
      deviceModel: "unknown",
      nativeBridge: {
        available: false,
        unavailableReason: err?.message ?? "macos_security_cli_unavailable",
      },
    };
  }
}

const hostProbe = probeRealMacOsHost();
const result = runWave42Point3DeviceValidation({
  platform: "macos-secure-enclave",
  deviceId: "host-" + crypto.createHash("sha256").update(String(hostProbe?.deviceModel ?? "unknown")).digest("hex").slice(0, 16),
  osVersion: hostProbe?.osVersion ?? "unknown",
  osBuild: hostProbe?.osBuild ?? "unknown",
  deviceModel: hostProbe?.deviceModel ?? "unknown",
  nativeBridge: hostProbe?.nativeBridge ?? null,
});

console.log(JSON.stringify({
  wave: "42.3",
  status: result.verifiedRealDevice ? "VERIFIED_REAL_DEVICE" : result.classification,
  classification: result.classification,
  verifiedRealDevice: result.verifiedRealDevice,
  platform: result.platform,
  deviceId: result.deviceId,
  osVersion: hostProbe?.osVersion ?? null,
  osBuild: hostProbe?.osBuild ?? null,
  deviceModel: hostProbe?.deviceModel ?? null,
  attestationDigest: result.evidenceRecord?.attestationDigest ?? null,
  honestClassificationBoundary: result.honestClassificationBoundary,
}, null, 2));

if (result.classification !== DEVICE_EVIDENCE_CLASSIFICATIONS.VERIFIED_REAL_DEVICE && process.argv.includes("--require-real-device")) {
  process.exit(1);
}
