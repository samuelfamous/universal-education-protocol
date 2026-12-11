import { ensureInstitutionalPilotSchema } from "./institutional-pilot-store.mjs";
import { generateInstitutionalOperationalReport } from "./institutional-operations-service.mjs";

const SENSITIVE_KEY_PATTERN = /(token|secret|password|authorization|bearer|jwt|jwks|private_key|ssn|dob|email|phone)/i;

export function sanitizeTelemetryPayload(value) {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeTelemetryPayload(item));
  }
  const sanitized = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else if (typeof val === "string" && /^Bearers+/i.test(val)) {
      sanitized[key] = "[REDACTED_BEARER]";
    } else {
      sanitized[key] = sanitizeTelemetryPayload(val);
    }
  }
  return Object.freeze(sanitized);
}

export function createMultiInstitutionTelemetryService(database) {
  ensureInstitutionalPilotSchema(database);

  function evaluateCohortReadiness({ cohortName = "wave-1", generatedAt = new Date().toISOString() } = {}) {
    const records = database.prepare(`
      SELECT tenant_id, institution_id, institution_type, jurisdiction_code, lifecycle_state
      FROM institutional_onboarding_records
      ORDER BY tenant_id ASC, institution_id ASC
    `).all();

    const institutionReports = records.map((rec) =>
      generateInstitutionalOperationalReport(database, {
        tenantId: rec.tenant_id,
        institutionId: rec.institution_id,
        generatedAt
      })
    );

    const readyCount = institutionReports.filter((r) => r.pilotReady).length;
    const blockedCount = institutionReports.length - readyCount;

    const revisionRows = database.prepare(`
      SELECT tenant_id, revision, updated_at
      FROM tenant_authority_revisions
      ORDER BY tenant_id ASC
    `).all();

    return sanitizeTelemetryPayload({
      cohortName,
      generatedAt,
      summary: {
        totalInstitutions: institutionReports.length,
        pilotReadyCount: readyCount,
        blockedOrSuspendedCount: blockedCount,
        allInstitutionsReady: institutionReports.length > 0 && blockedCount === 0
      },
      tenantRevisions: revisionRows,
      institutions: institutionReports
    });
  }

  return Object.freeze({
    evaluateCohortReadiness
  });
}
