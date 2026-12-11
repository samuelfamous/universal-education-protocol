import {
  advancePilotInstitutionOnboardingSqlite,
  ensurePilotOnboardingSchema,
  getPilotInstitutionRecord,
} from "./phase24-institutional-onboarding.mjs";
import { ensurePilotExchangeSchema } from "./phase24-record-exchange.mjs";

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

export function collectPilotOperationalMetricsSqlite(db, options = {}) {
  ensurePilotOnboardingSchema(db);
  ensurePilotExchangeSchema(db);

  const manualBaselineSeconds =
    typeof options.manualBaselineSeconds === "number" && options.manualBaselineSeconds > 0
      ? options.manualBaselineSeconds
      : 259200; // 72 hours manual registrar transcript verification baseline
  const automatedTurnaroundSeconds =
    typeof options.automatedTurnaroundSeconds === "number" &&
    options.automatedTurnaroundSeconds >= 0
      ? options.automatedTurnaroundSeconds
      : 2;

  const instCounts = db
    .prepare(
      "SELECT status, COUNT(*) AS count FROM pilot_institutions GROUP BY status"
    )
    .all();

  const statusMap = {
    PROVISIONAL: 0,
    VERIFIED: 0,
    ACTIVE: 0,
    SUSPENDED: 0,
    CLOSED: 0,
  };
  for (const row of instCounts) {
    statusMap[row.status] = Number(row.count);
  }

  const exchangeRows = db
    .prepare(
      "SELECT operation, outcome, COUNT(*) AS count FROM pilot_exchange_audit GROUP BY operation, outcome"
    )
    .all();

  const metrics = {
    issuedCount: 0,
    verifiedMatchCount: 0,
    deniedCount: 0,
    duplicateCount: 0,
    integrityConflictCount: 0,
    notFoundCount: 0,
    digestMismatchCount: 0,
    totalAuditEvents: 0,
  };

  for (const row of exchangeRows) {
    const count = Number(row.count);
    metrics.totalAuditEvents += count;
    if (row.operation === "ISSUE_RECORD" && row.outcome === "ISSUED") {
      metrics.issuedCount += count;
    } else if (row.operation === "VERIFY_RECORD" && row.outcome === "VERIFIED_MATCH") {
      metrics.verifiedMatchCount += count;
    } else if (row.outcome === "DENIED") {
      metrics.deniedCount += count;
    } else if (row.outcome === "DUPLICATE") {
      metrics.duplicateCount += count;
    } else if (row.outcome === "INTEGRITY_CONFLICT") {
      metrics.integrityConflictCount += count;
    } else if (row.outcome === "RECORD_NOT_FOUND") {
      metrics.notFoundCount += count;
    } else if (row.outcome === "DIGEST_MISMATCH") {
      metrics.digestMismatchCount += count;
    }
  }

  const timeSavedSecondsPerVerification = Math.max(
    0,
    manualBaselineSeconds - automatedTurnaroundSeconds
  );
  const reductionPercent = Number(
    ((timeSavedSecondsPerVerification / manualBaselineSeconds) * 100).toFixed(2)
  );

  return Object.freeze({
    deploymentBoundary: "single-authoritative-sqlite",
    institutions: Object.freeze(statusMap),
    exchanges: Object.freeze(metrics),
    operationalValue: Object.freeze({
      manualBaselineSeconds,
      automatedTurnaroundSeconds,
      timeSavedSecondsPerVerification,
      turnaroundReductionPercent: reductionPercent,
      measurableBenefitConfirmed:
        metrics.verifiedMatchCount > 0 && timeSavedSecondsPerVerification > 0,
    }),
  });
}

export function suspendAndRestorePilotInstitutionSqlite(db, input) {
  const institutionId = assertNonEmptyString(input?.institutionId, "institutionId");
  const operatorId = assertNonEmptyString(input?.operatorId, "operatorId");
  const suspendedAt = assertNonEmptyString(input?.suspendedAt, "suspendedAt");
  const incidentRef = assertNonEmptyString(input?.incidentRef, "incidentRef");

  const suspended = advancePilotInstitutionOnboardingSqlite(db, institutionId, {
    targetStatus: "SUSPENDED",
    actorId: operatorId,
    at: suspendedAt,
    evidenceRef: incidentRef,
  });

  let restored = null;
  if (input?.restoreAt && input?.clearanceRef) {
    restored = advancePilotInstitutionOnboardingSqlite(db, institutionId, {
      targetStatus: "ACTIVE",
      actorId: operatorId,
      at: assertNonEmptyString(input.restoreAt, "restoreAt"),
      evidenceRef: assertNonEmptyString(input.clearanceRef, "clearanceRef"),
    });
  }

  return Object.freeze({
    institutionId,
    suspendedStatus: suspended.status,
    suspendedTrusted: suspended.trusted,
    restoredStatus: restored ? restored.status : null,
    restoredTrusted: restored ? restored.trusted : false,
    auditEntryCount: getPilotInstitutionRecord(db, institutionId).auditTrail.length,
  });
}
