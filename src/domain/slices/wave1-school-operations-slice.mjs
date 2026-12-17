import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { assertHumanAuthority } from "../../authorization/human-authority.mjs";

export const MAX_LOW_DATA_MANIFEST_BYTES = 4096;

function assertNonEmptyString(val, fieldName) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
}

// Record times are the server's. A caller-supplied time could backdate a
// receipt, a licence or a consent, so it is refused rather than ignored.
function refuseCallerTimes(record, fields, label) {
  for (const field of fields) {
    if (record?.[field] !== undefined && record?.[field] !== null) {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${label}.${field} is set by the server and cannot be supplied.`);
    }
  }
}

function assertScope(context, requiredTenantId = null, requiredInstitutionId = null) {
  assertNonEmptyString(context?.tenant_id, "context.tenant_id");
  assertNonEmptyString(context?.institution_id, "context.institution_id");
  assertNonEmptyString(context?.actor_ref, "context.actor_ref");
  if (requiredTenantId && context.tenant_id !== requiredTenantId) {
    throw new Error("TENANT_SCOPE_MISMATCH: Context tenant does not match target tenant.");
  }
  if (requiredInstitutionId && context.institution_id !== requiredInstitutionId) {
    throw new Error("INSTITUTION_SCOPE_MISMATCH: Context institution does not match target institution.");
  }
}

// Booking times must carry an explicit offset (Z or +hh:mm) so that two
// devices in different time zones cannot disagree about whether slots overlap.
const EXPLICIT_OFFSET_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function normalizeBookingTime(value, fieldName) {
  if (typeof value !== "string" || !EXPLICIT_OFFSET_TIMESTAMP.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be an ISO 8601 timestamp with an explicit offset.`);
  }
  return new Date(value).toISOString();
}

// Stage 7.9 content distribution scopes. These are the only scopes a licence
// record can grant; anything else is refused.
export const CONTENT_DISTRIBUTION_SCOPE = Object.freeze({
  INSTITUTION_ONLY: "INSTITUTION_ONLY",
  TENANT: "TENANT",
  OPEN: "OPEN",
});

const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;

export const RESOURCE_BOOKING_STATUS = Object.freeze({ CONFIRMED: "CONFIRMED", CANCELLED: "CANCELLED" });

function computeManifestDigest(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS content_bundles (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      bundle_id TEXT NOT NULL,
      subject_code TEXT NOT NULL,
      title TEXT NOT NULL,
      content_digest TEXT NOT NULL,
      manifest_digest TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, bundle_id)
    );

    CREATE TABLE IF NOT EXISTS operations_tasks (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      facility_ref TEXT NOT NULL,
      task_code TEXT NOT NULL,
      cycle_ref TEXT NOT NULL,
      status_label TEXT NOT NULL,
      notes TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS operations_inventory (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      facility_ref TEXT NOT NULL,
      asset_category TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      condition_status TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, asset_id)
    );

    CREATE TABLE IF NOT EXISTS family_notices (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      notice_ref TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      topic TEXT NOT NULL,
      message_summary TEXT NOT NULL,
      delivery_recorded INTEGER NOT NULL DEFAULT 1,
      underlying_action_completed INTEGER NOT NULL DEFAULT 0,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, notice_ref)
    );

    CREATE TABLE IF NOT EXISTS parental_consents (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      consent_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      consent_scope TEXT NOT NULL,
      consent_status TEXT NOT NULL,
      supersedes_consent_id TEXT,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, consent_id)
    );

    CREATE TABLE IF NOT EXISTS caregiver_conferences (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      conference_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      educator_ref TEXT NOT NULL,
      topic TEXT NOT NULL,
      summary TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, conference_id)
    );

    CREATE TABLE IF NOT EXISTS operations_change_history (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      previous_json TEXT,
      current_json TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (tenant_id, institution_id, entity_type, entity_id, revision)
    );

    CREATE TABLE IF NOT EXISTS operations_resource_bookings (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      booking_id TEXT NOT NULL,
      resource_ref TEXT NOT NULL,
      facility_ref TEXT NOT NULL,
      purpose TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED')),
      booked_by TEXT NOT NULL,
      booked_at TEXT NOT NULL,
      evidence_ref TEXT,
      cancelled_by TEXT,
      cancelled_at TEXT,
      cancellation_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, booking_id),
      CHECK (starts_at < ends_at)
    );

    CREATE INDEX IF NOT EXISTS idx_resource_bookings_slot
      ON operations_resource_bookings (tenant_id, institution_id, resource_ref, status, starts_at);

    CREATE TRIGGER IF NOT EXISTS trg_resource_bookings_no_delete
    BEFORE DELETE ON operations_resource_bookings
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: bookings are cancelled, never deleted.");
    END;

    CREATE TRIGGER IF NOT EXISTS trg_operations_history_no_update
    BEFORE UPDATE ON operations_change_history
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: operations change history is immutable.");
    END;

    CREATE TRIGGER IF NOT EXISTS trg_operations_history_no_delete
    BEFORE DELETE ON operations_change_history
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: operations change history cannot be deleted.");
    END;
  `);
  // Tables created before revisions existed gain the column; their rows count
  // as revision 1.
  for (const table of ["operations_tasks", "operations_inventory"]) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes("revision")) db.exec(`ALTER TABLE ${table} ADD COLUMN revision INTEGER NOT NULL DEFAULT 1`);
  }
  // Stage 7.8 family communication: guardian verification and acknowledgement.
  // Records made before verification existed are labelled UNVERIFIED.
  const addColumn = (table, column, ddl) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  };
  addColumn("family_notices", "guardian_verification", "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  addColumn("family_notices", "acknowledged_by", "TEXT");
  addColumn("family_notices", "acknowledged_at", "TEXT");
  addColumn("parental_consents", "guardian_verification", "TEXT NOT NULL DEFAULT 'UNVERIFIED'");
  // Stage 7.9 content versioning: a bundle may name the bundle it replaces.
  addColumn("content_bundles", "supersedes_bundle_id", "TEXT");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_content_bundles_single_successor
      ON content_bundles (tenant_id, institution_id, supersedes_bundle_id) WHERE supersedes_bundle_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS content_licenses (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      bundle_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      license_id TEXT NOT NULL,
      rights_holder TEXT NOT NULL,
      attribution_text TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      distribution_scope TEXT NOT NULL CHECK (distribution_scope IN ('INSTITUTION_ONLY', 'TENANT', 'OPEN')),
      valid_until TEXT,
      change_reason TEXT,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (tenant_id, institution_id, bundle_id, revision)
    );

    CREATE TRIGGER IF NOT EXISTS trg_content_licenses_no_update
    BEFORE UPDATE ON content_licenses
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: licence records are immutable; record a new revision.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_content_licenses_no_delete
    BEFORE DELETE ON content_licenses
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: licence records cannot be deleted.');
    END;
  `);
  // One successor per consent record. Older data that already forked keeps
  // working: the index is skipped and those chains read as ambiguous (not consent).
  try {
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_parental_consents_single_successor
      ON parental_consents (tenant_id, institution_id, supersedes_consent_id) WHERE supersedes_consent_id IS NOT NULL`);
  } catch {
    // Left to the ambiguity checks in findConsentHeads.
  }
}

export function createWave1SchoolOperationsSlice({
  dbPath = ":memory:",
  sharedServices = null,
  offlineBridge = null,
  resolveGuardianAuthority = null,
} = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);

  // Audience authorization for family communication. With a resolver configured,
  // a guardian without current authority for the learner is refused, and so is a
  // resolver failure. Without one, the record is labelled UNVERIFIED rather than
  // presented as verified.
  async function verifyGuardian(context, learnerRef, guardianRef) {
    if (typeof resolveGuardianAuthority !== "function") return "UNVERIFIED";
    let result;
    try {
      result = await resolveGuardianAuthority({
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        learner_ref: learnerRef,
        guardian_ref: guardianRef,
      });
    } catch {
      result = null;
    }
    if (result?.authorized !== true) {
      throw new Error(`GUARDIAN_AUTHORITY_REFUSED: ${guardianRef} has no verified authority for ${learnerRef}.`);
    }
    return "VERIFIED";
  }

  function readCurrentLicense(context, bundleId) {
    const row = db.prepare(`
      SELECT revision, license_id, rights_holder, attribution_text, source_ref, distribution_scope, valid_until,
             change_reason, recorded_by, recorded_at, evidence_ref
      FROM content_licenses WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?
      ORDER BY revision DESC LIMIT 1
    `).get(context.tenant_id, context.institution_id, bundleId);
    return row ? Object.freeze({ ...row }) : null;
  }

  // The current consent records for a learner, guardian and scope: those no
  // other record supersedes. More than one means the chain is ambiguous.
  function findConsentHeads(context, learnerRef, guardianRef, scope) {
    const rows = db.prepare(`
      SELECT c.* FROM parental_consents c
      WHERE c.tenant_id = ? AND c.institution_id = ? AND c.learner_ref = ? AND c.guardian_ref = ? AND c.consent_scope = ?
        AND NOT EXISTS (
          SELECT 1 FROM parental_consents n
          WHERE n.tenant_id = c.tenant_id AND n.institution_id = c.institution_id AND n.supersedes_consent_id = c.consent_id
        )
      ORDER BY c.recorded_at DESC, c.consent_id DESC
    `).all(context.tenant_id, context.institution_id, learnerRef, guardianRef, scope);
    return rows;
  }

  async function authorize({ domainId, action, resourceRef, context, mode }) {
    // Fail closed: no authorization service, an explicitly unauthenticated
    // caller, or any decision other than an explicit permit denies the action.
    if (context?.authenticated === false) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (UNAUTHENTICATED).`);
    }
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    const decision = await sharedServices.authorization.authorizeOperation({
      requesting_domain_id: domainId,
      action,
      resource_ref: resourceRef,
      actor_context: {
        actor_ref: context.actor_ref,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        roles: Array.isArray(context.roles) ? context.roles : [],
        authenticated: context.authenticated !== false,
      },
      execution_mode: mode === "OFFLINE" ? "OFFLINE" : "ONLINE",
    });
    if (!decision || decision.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (${decision?.reason ?? "DENY"}).`);
    }
    return decision;
  }

  // Stage 7.6 accountable changes: an existing task or asset changes only when the
  // caller names the revision it is replacing (no last-write-wins), never from
  // an offline capture, and every version is kept in append-only history.
  function checkVersionedChange({ table, idColumn, context, id, expectedRevision, mode }) {
    const existing = db.prepare(`SELECT * FROM ${table} WHERE tenant_id = ? AND institution_id = ? AND ${idColumn} = ?`)
      .get(context.tenant_id, context.institution_id, id);
    if (!existing) return { existing: null, nextRevision: 1 };
    if (String(mode).toUpperCase() === "OFFLINE") {
      throw new Error(`OFFLINE_OVERWRITE_FORBIDDEN: ${id} already exists; offline capture cannot change it.`);
    }
    if (expectedRevision !== existing.revision) {
      throw new Error(
        `OPERATIONS_REVISION_CONFLICT: ${id} is at revision ${existing.revision}; the change named ${expectedRevision ?? "none"}. Last-write-wins is prohibited.`
      );
    }
    return { existing, nextRevision: existing.revision + 1 };
  }

  function writeVersioned({ entityType, id, context, existing, current, evidenceRef, now, write }) {
    db.exec("BEGIN IMMEDIATE");
    try {
      write();
      db.prepare(`
        INSERT INTO operations_change_history (
          tenant_id, institution_id, entity_type, entity_id, revision, previous_json, current_json, changed_by, changed_at, evidence_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        entityType,
        id,
        current.revision,
        existing ? JSON.stringify(existing) : null,
        JSON.stringify(current),
        context.actor_ref,
        now,
        evidenceRef ?? null
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  async function maybeQueueOffline({ domainId, action, payload, mode }) {
    if (String(mode).toUpperCase() !== "OFFLINE") {
      return { queued: false, authoritative_acceptance: true };
    }
    if (typeof offlineBridge?.captureOfflineCommand === "function") {
      await offlineBridge.captureOfflineCommand({ domain_id: domainId, action, payload });
    }
    return {
      queued: true,
      sync_state: "PROVISIONAL_OFFLINE",
      authoritative_acceptance: false,
    };
  }

  return Object.freeze({
    async registerContentBundle({ context, bundle, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(bundle, ["recorded_at"], "bundle");
      assertNonEmptyString(bundle?.bundle_id, "bundle.bundle_id");
      assertNonEmptyString(bundle?.subject_code, "bundle.subject_code");
      assertNonEmptyString(bundle?.content_digest, "bundle.content_digest");
      if (!SHA256_DIGEST.test(bundle.content_digest)) {
        throw new Error("INVALID_FIELD: bundle.content_digest must be sha256: followed by 64 lowercase hex characters.");
      }
      const title = typeof bundle.title === "string" && bundle.title.trim() ? bundle.title.trim() : bundle.bundle_id;
      // The size is the real size of the content; no default is assumed.
      if (typeof bundle.size_bytes !== "number" || !Number.isSafeInteger(bundle.size_bytes) || bundle.size_bytes < 0) {
        throw new Error("INVALID_FIELD: bundle.size_bytes must be a non-negative integer.");
      }
      const sizeBytes = bundle.size_bytes;
      const supersedesBundleId = typeof bundle.supersedes_bundle_id === "string" && bundle.supersedes_bundle_id.trim()
        ? bundle.supersedes_bundle_id.trim()
        : null;
      const manifestBytes = Buffer.byteLength(JSON.stringify(bundle), "utf8");
      if (manifestBytes > MAX_LOW_DATA_MANIFEST_BYTES) {
        throw new Error(`LOW_DATA_MANIFEST_EXCEEDED: Bundle manifest (${manifestBytes}B) exceeds 4096B low-data limit.`);
      }

      await authorize({
        domainId: "resources_and_content",
        action: "resources.register_content_bundle",
        resourceRef: `bundle:${bundle.bundle_id}`,
        context,
        mode,
      });

      const existing = db.prepare(`
        SELECT bundle_id FROM content_bundles
        WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?
      `).get(context.tenant_id, context.institution_id, bundle.bundle_id);
      if (existing) {
        throw new Error(`CONFLICT_ALREADY_EXISTS: Content bundle ${bundle.bundle_id} already exists.`);
      }
      // A new version names the bundle it replaces: same subject, and only the
      // current version can be replaced, so there is one line of versions.
      if (supersedesBundleId) {
        const prior = db.prepare(`
          SELECT subject_code FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?
        `).get(context.tenant_id, context.institution_id, supersedesBundleId);
        if (!prior || prior.subject_code !== bundle.subject_code) {
          throw new Error(`CONTENT_VERSION_INVALID: ${supersedesBundleId} is not a bundle for subject ${bundle.subject_code}.`);
        }
        const successor = db.prepare(`
          SELECT bundle_id FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND supersedes_bundle_id = ?
        `).get(context.tenant_id, context.institution_id, supersedesBundleId);
        if (successor) {
          throw new Error(`CONTENT_VERSION_ALREADY_SUPERSEDED: ${supersedesBundleId} was already replaced by ${successor.bundle_id}.`);
        }
      }

      const offlineMeta = await maybeQueueOffline({
        domainId: "resources_and_content",
        action: "resources.register_content_bundle",
        payload: bundle,
        mode,
      });

      const now = new Date().toISOString();
      const manifestDigest = computeManifestDigest({
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        bundle_id: bundle.bundle_id,
        content_digest: bundle.content_digest,
        size_bytes: sizeBytes,
      });

      db.prepare(`
        INSERT INTO content_bundles (
          tenant_id, institution_id, bundle_id, subject_code, title,
          content_digest, manifest_digest, size_bytes, authoritative_acceptance,
          recorded_by, recorded_at, supersedes_bundle_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        bundle.bundle_id,
        bundle.subject_code,
        title,
        bundle.content_digest,
        manifestDigest,
        sizeBytes,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now,
        supersedesBundleId
      );

      return Object.freeze({
        bundle_id: bundle.bundle_id,
        subject_code: bundle.subject_code,
        title,
        content_digest: bundle.content_digest,
        manifest_digest: manifestDigest,
        size_bytes: sizeBytes,
        supersedes_bundle_id: supersedesBundleId,
        license_status: "UNLICENSED",
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Licence, attribution and provenance for a bundle. The first record needs no
    // revision; a change must name the current revision and give a reason.
    async recordContentLicense({ context, bundleId, license, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(license, ["recorded_at"], "license");
      // Whether content may be used and shared is a rights decision made by an
      // accountable person (Stage 8.4), never by an AI or automated actor.
      assertHumanAuthority(context, "resources.record_content_license");
      assertNonEmptyString(bundleId, "bundleId");
      if (String(mode).toUpperCase() !== "ONLINE") {
        throw new Error("OFFLINE_LICENSE_CHANGE_FORBIDDEN: licence records must be made online.");
      }
      for (const field of ["license_id", "rights_holder", "attribution_text", "source_ref", "distribution_scope"]) {
        assertNonEmptyString(license?.[field], `license.${field}`);
      }
      if (!Object.values(CONTENT_DISTRIBUTION_SCOPE).includes(license.distribution_scope)) {
        throw new Error(`INVALID_FIELD: license.distribution_scope must be one of ${Object.values(CONTENT_DISTRIBUTION_SCOPE).join(", ")}.`);
      }
      const validUntil = license.valid_until ?? null;
      if (validUntil !== null && (typeof validUntil !== "string" || Number.isNaN(Date.parse(validUntil)))) {
        throw new Error("INVALID_FIELD: license.valid_until must be a timestamp or null.");
      }
      const decision = await authorize({ domainId: "resources_and_content", action: "resources.record_content_license", resourceRef: `bundle:${bundleId}`, context, mode: "ONLINE" });
      const bundleRow = db.prepare(`SELECT bundle_id FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?`)
        .get(context.tenant_id, context.institution_id, bundleId);
      if (!bundleRow) throw new Error(`CONTENT_BUNDLE_NOT_FOUND: ${bundleId}`);
      const current = readCurrentLicense(context, bundleId);
      if (current) {
        if (license.expected_revision !== current.revision) {
          throw new Error(`CONTENT_LICENSE_REVISION_CONFLICT: ${bundleId} licence is at revision ${current.revision}; the change named ${license.expected_revision ?? "none"}.`);
        }
        assertNonEmptyString(license.change_reason, "license.change_reason");
      }
      const revision = current ? current.revision + 1 : 1;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO content_licenses (
          tenant_id, institution_id, bundle_id, revision, license_id, rights_holder, attribution_text, source_ref,
          distribution_scope, valid_until, change_reason, recorded_by, recorded_at, evidence_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(context.tenant_id, context.institution_id, bundleId, revision, license.license_id, license.rights_holder,
        license.attribution_text, license.source_ref, license.distribution_scope, validUntil,
        current ? license.change_reason : null, context.actor_ref, now, decision?.evidence_ref ?? null);
      return Object.freeze({ bundle_id: bundleId, ...readCurrentLicense(context, bundleId) });
    },

    // Whether a bundle may be distributed to an institution. Refuses unless the
    // bundle is online-accepted, intact, the current version, and licensed for
    // that recipient now.
    async checkContentDistribution({ context, bundleId, recipientTenantId, recipientInstitutionId, asOf = null }) {
      assertScope(context);
      assertNonEmptyString(bundleId, "bundleId");
      assertNonEmptyString(recipientTenantId, "recipientTenantId");
      assertNonEmptyString(recipientInstitutionId, "recipientInstitutionId");
      const at = asOf === null ? Date.now() : Date.parse(asOf);
      if (Number.isNaN(at)) throw new Error("INVALID_FIELD: asOf must be a timestamp.");
      await authorize({ domainId: "resources_and_content", action: "resources.check_content_distribution", resourceRef: `bundle:${bundleId}`, context, mode: "ONLINE" });
      const row = db.prepare(`SELECT * FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?`)
        .get(context.tenant_id, context.institution_id, bundleId);
      if (!row) throw new Error(`CONTENT_BUNDLE_NOT_FOUND: ${bundleId}`);
      const reasons = [];
      if (!row.authoritative_acceptance) reasons.push("BUNDLE_PROVISIONAL");
      const expectedManifest = computeManifestDigest({
        tenant_id: row.tenant_id, institution_id: row.institution_id, bundle_id: row.bundle_id,
        content_digest: row.content_digest, size_bytes: row.size_bytes,
      });
      if (expectedManifest !== row.manifest_digest) reasons.push("MANIFEST_NOT_VERIFIED");
      const successor = db.prepare(`SELECT bundle_id FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND supersedes_bundle_id = ?`)
        .get(context.tenant_id, context.institution_id, bundleId);
      if (successor) reasons.push("SUPERSEDED");
      const license = readCurrentLicense(context, bundleId);
      if (!license) {
        reasons.push("LICENSE_REQUIRED");
      } else {
        if (license.valid_until !== null && Date.parse(license.valid_until) <= at) reasons.push("LICENSE_EXPIRED");
        const sameTenant = recipientTenantId === context.tenant_id;
        const sameInstitution = sameTenant && recipientInstitutionId === context.institution_id;
        if (license.distribution_scope === CONTENT_DISTRIBUTION_SCOPE.INSTITUTION_ONLY && !sameInstitution) reasons.push("OUTSIDE_LICENSED_SCOPE");
        if (license.distribution_scope === CONTENT_DISTRIBUTION_SCOPE.TENANT && !sameTenant) reasons.push("OUTSIDE_LICENSED_SCOPE");
      }
      return Object.freeze({
        bundle_id: bundleId,
        recipient_tenant_id: recipientTenantId,
        recipient_institution_id: recipientInstitutionId,
        distribution_permitted: reasons.length === 0,
        refusal_reasons: Object.freeze(reasons),
        superseded_by: successor?.bundle_id ?? null,
        attribution_text: license?.attribution_text ?? null,
        license_id: license?.license_id ?? null,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getContentBundle({ context, bundleId }) {
      assertScope(context);
      await authorize({ domainId: "resources_and_content", action: "resources.get_content_bundle", resourceRef: `bundle:${bundleId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(bundleId, "bundleId");
      const row = db.prepare(`
        SELECT * FROM content_bundles
        WHERE tenant_id = ? AND institution_id = ? AND bundle_id = ?
      `).get(tenantId, institutionId, bundleId);
      if (!row) return null;
      const expectedManifest = computeManifestDigest({
        tenant_id: row.tenant_id,
        institution_id: row.institution_id,
        bundle_id: row.bundle_id,
        content_digest: row.content_digest,
        size_bytes: row.size_bytes,
      });
      const license = readCurrentLicense(context, bundleId);
      const successor = db.prepare(`SELECT bundle_id FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND supersedes_bundle_id = ?`)
        .get(tenantId, institutionId, bundleId);
      return Object.freeze({
        ...row,
        manifest_verified: expectedManifest === row.manifest_digest,
        authoritative_acceptance: Boolean(row.authoritative_acceptance),
        superseded_by: successor?.bundle_id ?? null,
        license_status: license ? "LICENSED" : "UNLICENSED",
        license,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listContentBundles({ context, subjectCode = null }) {
      assertScope(context);
      await authorize({ domainId: "resources_and_content", action: "resources.list_content_bundles", resourceRef: `institution:${context.institution_id}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      const rows = subjectCode
        ? db.prepare(`SELECT * FROM content_bundles WHERE tenant_id = ? AND institution_id = ? AND subject_code = ? ORDER BY recorded_at ASC, bundle_id ASC`).all(tenantId, institutionId, subjectCode)
        : db.prepare(`SELECT * FROM content_bundles WHERE tenant_id = ? AND institution_id = ? ORDER BY recorded_at ASC, bundle_id ASC`).all(tenantId, institutionId);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    async recordOperationsTask({ context, task, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(task, ["recorded_at", "changed_at"], "task");
      assertNonEmptyString(task?.facility_ref, "task.facility_ref");
      assertNonEmptyString(task?.task_code, "task.task_code");
      assertNonEmptyString(task?.cycle_ref, "task.cycle_ref");
      assertNonEmptyString(task?.status_label, "task.status_label");
      const taskId = typeof task.task_id === "string" && task.task_id.trim()
        ? task.task_id.trim()
        : `ops-${task.facility_ref}-${task.cycle_ref}-${task.task_code}`;
      const notes = typeof task.notes === "string" ? task.notes : "";

      const decision = await authorize({
        domainId: "institutional_operations",
        action: "operations.record_operations_task",
        resourceRef: `facility:${task.facility_ref}`,
        context,
        mode,
      });
      const { existing, nextRevision } = checkVersionedChange({
        table: "operations_tasks",
        idColumn: "task_id",
        context,
        id: taskId,
        expectedRevision: task.expected_revision,
        mode,
      });

      const offlineMeta = await maybeQueueOffline({
        domainId: "institutional_operations",
        action: "operations.record_operations_task",
        payload: { ...task, task_id: taskId },
        mode,
      });

      const now = new Date().toISOString();
      const taskRow = {
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        task_id: taskId,
        facility_ref: task.facility_ref,
        task_code: task.task_code,
        cycle_ref: task.cycle_ref,
        status_label: task.status_label,
        notes,
        authoritative_acceptance: offlineMeta.authoritative_acceptance ? 1 : 0,
        recorded_by: context.actor_ref,
        recorded_at: now,
        revision: nextRevision,
      };
      writeVersioned({
        entityType: "operations_task",
        id: taskId,
        context,
        existing,
        current: taskRow,
        evidenceRef: decision?.evidence_ref,
        now,
        write: () =>
          db.prepare(`
            INSERT OR REPLACE INTO operations_tasks (
              tenant_id, institution_id, task_id, facility_ref, task_code,
              cycle_ref, status_label, notes, authoritative_acceptance,
              recorded_by, recorded_at, revision
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(...Object.values(taskRow)),
      });

      return Object.freeze({
        task_id: taskId,
        facility_ref: task.facility_ref,
        task_code: task.task_code,
        cycle_ref: task.cycle_ref,
        status_label: task.status_label,
        notes,
        revision: nextRevision,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Authorized read of the change history for one task or asset.
    async listOperationsChangeHistory({ context, entityType, entityId }) {
      assertScope(context);
      if (!["operations_task", "inventory_asset"].includes(entityType)) {
        throw new Error("INVALID_FIELD: entityType must be operations_task or inventory_asset.");
      }
      assertNonEmptyString(entityId, "entityId");
      await authorize({ domainId: "institutional_operations", action: "operations.list_change_history", resourceRef: `${entityType}:${entityId}`, context, mode: "ONLINE" });
      return Object.freeze(
        db.prepare(`
          SELECT revision, previous_json, current_json, changed_by, changed_at, evidence_ref
          FROM operations_change_history
          WHERE tenant_id = ? AND institution_id = ? AND entity_type = ? AND entity_id = ?
          ORDER BY revision
        `).all(context.tenant_id, context.institution_id, entityType, entityId).map((r) =>
          Object.freeze({
            revision: r.revision,
            previous: r.previous_json ? JSON.parse(r.previous_json) : null,
            current: JSON.parse(r.current_json),
            changed_by: r.changed_by,
            changed_at: r.changed_at,
            evidence_ref: r.evidence_ref,
          })
        )
      );
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listOperationsTasks({ context, facilityRef }) {
      assertScope(context);
      assertNonEmptyString(facilityRef, "facilityRef");
      await authorize({ domainId: "institutional_operations", action: "operations.list_operations_tasks", resourceRef: `facility:${facilityRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(facilityRef, "facilityRef");
      const rows = db.prepare(`
        SELECT * FROM operations_tasks
        WHERE tenant_id = ? AND institution_id = ? AND facility_ref = ?
        ORDER BY recorded_at ASC, task_id ASC
      `).all(tenantId, institutionId, facilityRef);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    async recordInventoryAsset({ context, asset, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(asset, ["recorded_at", "changed_at"], "asset");
      assertNonEmptyString(asset?.asset_id, "asset.asset_id");
      assertNonEmptyString(asset?.facility_ref, "asset.facility_ref");
      assertNonEmptyString(asset?.asset_category, "asset.asset_category");
      assertNonEmptyString(asset?.condition_status, "asset.condition_status");
      const quantity = asset.quantity;
      if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 0) {
        throw new Error("INVALID_FIELD: asset.quantity must be a non-negative integer.");
      }

      const decision = await authorize({
        domainId: "institutional_operations",
        action: "operations.record_inventory_asset",
        resourceRef: `facility:${asset.facility_ref}`,
        context,
        mode,
      });
      const { existing, nextRevision } = checkVersionedChange({
        table: "operations_inventory",
        idColumn: "asset_id",
        context,
        id: asset.asset_id,
        expectedRevision: asset.expected_revision,
        mode,
      });

      const offlineMeta = await maybeQueueOffline({
        domainId: "institutional_operations",
        action: "operations.record_inventory_asset",
        payload: asset,
        mode,
      });

      const now = new Date().toISOString();
      const assetRow = {
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        asset_id: asset.asset_id,
        facility_ref: asset.facility_ref,
        asset_category: asset.asset_category,
        quantity,
        condition_status: asset.condition_status,
        authoritative_acceptance: offlineMeta.authoritative_acceptance ? 1 : 0,
        recorded_by: context.actor_ref,
        recorded_at: now,
        revision: nextRevision,
      };
      writeVersioned({
        entityType: "inventory_asset",
        id: asset.asset_id,
        context,
        existing,
        current: assetRow,
        evidenceRef: decision?.evidence_ref,
        now,
        write: () =>
          db.prepare(`
            INSERT OR REPLACE INTO operations_inventory (
              tenant_id, institution_id, asset_id, facility_ref, asset_category,
              quantity, condition_status, authoritative_acceptance, recorded_by, recorded_at, revision
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(...Object.values(assetRow)),
      });

      return Object.freeze({
        asset_id: asset.asset_id,
        facility_ref: asset.facility_ref,
        asset_category: asset.asset_category,
        quantity,
        condition_status: asset.condition_status,
        revision: nextRevision,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listInventoryAssets({ context, facilityRef }) {
      assertScope(context);
      await authorize({ domainId: "institutional_operations", action: "operations.list_inventory_assets", resourceRef: `facility:${facilityRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(facilityRef, "facilityRef");
      const rows = db.prepare(`
        SELECT * FROM operations_inventory
        WHERE tenant_id = ? AND institution_id = ? AND facility_ref = ?
        ORDER BY recorded_at ASC, asset_id ASC
      `).all(tenantId, institutionId, facilityRef);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    // Stage 7.6 resource allocation: a room or piece of equipment can hold only
    // one confirmed booking at a time. Booking is online only, because only the
    // authoritative store can see every other booking; an offline device could
    // not prove the slot is free.
    async bookResource({ context, booking, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(booking, ["booked_at", "cancelled_at"], "booking");
      assertNonEmptyString(booking?.booking_id, "booking.booking_id");
      assertNonEmptyString(booking?.resource_ref, "booking.resource_ref");
      assertNonEmptyString(booking?.facility_ref, "booking.facility_ref");
      assertNonEmptyString(booking?.purpose, "booking.purpose");
      const startsAt = normalizeBookingTime(booking.starts_at, "booking.starts_at");
      const endsAt = normalizeBookingTime(booking.ends_at, "booking.ends_at");
      if (!(startsAt < endsAt)) {
        throw new Error("INVALID_FIELD: booking.ends_at must be after booking.starts_at.");
      }
      if (String(mode).toUpperCase() === "OFFLINE") {
        throw new Error("OFFLINE_BOOKING_FORBIDDEN: resource bookings need the authoritative store to check for conflicts.");
      }
      const decision = await authorize({
        domainId: "institutional_operations",
        action: "operations.book_resource",
        resourceRef: `resource:${booking.resource_ref}`,
        context,
        mode: "ONLINE",
      });

      db.exec("BEGIN IMMEDIATE");
      let inTransaction = true;
      try {
        const existing = db.prepare(`
          SELECT * FROM operations_resource_bookings WHERE tenant_id = ? AND institution_id = ? AND booking_id = ?
        `).get(context.tenant_id, context.institution_id, booking.booking_id);
        if (existing) {
          const same = existing.resource_ref === booking.resource_ref && existing.facility_ref === booking.facility_ref
            && existing.purpose === booking.purpose && existing.starts_at === startsAt && existing.ends_at === endsAt
            && existing.status === RESOURCE_BOOKING_STATUS.CONFIRMED;
          if (!same) {
            throw new Error(`BOOKING_ID_CONFLICT: ${booking.booking_id} already exists with different details or is cancelled.`);
          }
          db.exec("COMMIT");
          inTransaction = false;
          return Object.freeze({ ...existing, replayed: true });
        }
        // Half-open intervals: a booking ending at 10:00 does not clash with one starting at 10:00.
        const clash = db.prepare(`
          SELECT booking_id, starts_at, ends_at FROM operations_resource_bookings
          WHERE tenant_id = ? AND institution_id = ? AND resource_ref = ? AND status = 'CONFIRMED'
            AND starts_at < ? AND ? < ends_at
          ORDER BY starts_at LIMIT 1
        `).get(context.tenant_id, context.institution_id, booking.resource_ref, endsAt, startsAt);
        if (clash) {
          throw new Error(
            `RESOURCE_BOOKING_CONFLICT: ${booking.resource_ref} is already booked by ${clash.booking_id} from ${clash.starts_at} to ${clash.ends_at}.`
          );
        }
        const row = {
          tenant_id: context.tenant_id,
          institution_id: context.institution_id,
          booking_id: booking.booking_id,
          resource_ref: booking.resource_ref,
          facility_ref: booking.facility_ref,
          purpose: booking.purpose,
          starts_at: startsAt,
          ends_at: endsAt,
          status: RESOURCE_BOOKING_STATUS.CONFIRMED,
          booked_by: context.actor_ref,
          booked_at: new Date().toISOString(),
          evidence_ref: decision?.evidence_ref ?? null,
        };
        db.prepare(`
          INSERT INTO operations_resource_bookings (
            tenant_id, institution_id, booking_id, resource_ref, facility_ref, purpose,
            starts_at, ends_at, status, booked_by, booked_at, evidence_ref
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(...Object.values(row));
        db.exec("COMMIT");
        inTransaction = false;
        return Object.freeze({ ...row, cancelled_by: null, cancelled_at: null, cancellation_reason: null, replayed: false });
      } catch (err) {
        if (inTransaction) db.exec("ROLLBACK");
        throw err;
      }
    },

    // Cancelling frees the slot but keeps the booking, with who cancelled it and why.
    async cancelResourceBooking({ context, bookingId, reason, mode = "ONLINE" }) {
      assertScope(context);
      assertNonEmptyString(bookingId, "bookingId");
      assertNonEmptyString(reason, "reason");
      if (String(mode).toUpperCase() === "OFFLINE") {
        throw new Error("OFFLINE_BOOKING_FORBIDDEN: resource bookings are changed online only.");
      }
      await authorize({
        domainId: "institutional_operations",
        action: "operations.cancel_resource_booking",
        resourceRef: `booking:${bookingId}`,
        context,
        mode: "ONLINE",
      });
      const now = new Date().toISOString();
      const result = db.prepare(`
        UPDATE operations_resource_bookings
        SET status = 'CANCELLED', cancelled_by = ?, cancelled_at = ?, cancellation_reason = ?
        WHERE tenant_id = ? AND institution_id = ? AND booking_id = ? AND status = 'CONFIRMED'
      `).run(context.actor_ref, now, reason, context.tenant_id, context.institution_id, bookingId);
      if (result.changes !== 1) {
        const exists = db.prepare(`
          SELECT status FROM operations_resource_bookings WHERE tenant_id = ? AND institution_id = ? AND booking_id = ?
        `).get(context.tenant_id, context.institution_id, bookingId);
        throw new Error(exists
          ? `BOOKING_NOT_ACTIVE: ${bookingId} is ${exists.status}.`
          : `BOOKING_NOT_FOUND: ${bookingId}.`);
      }
      return Object.freeze({ booking_id: bookingId, status: RESOURCE_BOOKING_STATUS.CANCELLED, cancelled_by: context.actor_ref, cancelled_at: now, cancellation_reason: reason });
    },

    // Authorized read of a resource's bookings, optionally limited to a window.
    async listResourceBookings({ context, resourceRef, from = null, to = null, includeCancelled = false }) {
      assertScope(context);
      assertNonEmptyString(resourceRef, "resourceRef");
      const fromAt = from === null ? null : normalizeBookingTime(from, "from");
      const toAt = to === null ? null : normalizeBookingTime(to, "to");
      await authorize({ domainId: "institutional_operations", action: "operations.list_resource_bookings", resourceRef: `resource:${resourceRef}`, context, mode: "ONLINE" });
      const rows = db.prepare(`
        SELECT * FROM operations_resource_bookings
        WHERE tenant_id = ? AND institution_id = ? AND resource_ref = ?
          AND (? = 1 OR status = 'CONFIRMED')
          AND (? IS NULL OR ends_at > ?)
          AND (? IS NULL OR starts_at < ?)
        ORDER BY starts_at, booking_id
      `).all(context.tenant_id, context.institution_id, resourceRef, includeCancelled ? 1 : 0, fromAt, fromAt, toAt, toAt);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    async recordFamilyNotice({ context, notice, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(notice, ["recorded_at", "acknowledged_at"], "notice");
      assertNonEmptyString(notice?.guardian_ref, "notice.guardian_ref");
      assertNonEmptyString(notice?.learner_ref, "notice.learner_ref");
      assertNonEmptyString(notice?.notice_ref, "notice.notice_ref");
      assertNonEmptyString(notice?.topic, "notice.topic");
      const summary = typeof notice.summary === "string" ? notice.summary : notice.topic;

      await authorize({
        domainId: "family_communication",
        action: "family.record_family_notice",
        resourceRef: `learner:${notice.learner_ref}`,
        context,
        mode,
      });
      const guardianVerification = await verifyGuardian(context, notice.learner_ref, notice.guardian_ref);

      const existing = db.prepare(`
        SELECT notice_ref FROM family_notices
        WHERE tenant_id = ? AND institution_id = ? AND notice_ref = ?
      `).get(context.tenant_id, context.institution_id, notice.notice_ref);
      if (existing) {
        throw new Error(`CONFLICT_ALREADY_EXISTS: Family notice ${notice.notice_ref} already exists.`);
      }

      const offlineMeta = await maybeQueueOffline({
        domainId: "family_communication",
        action: "family.record_family_notice",
        payload: notice,
        mode,
      });

      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO family_notices (
          tenant_id, institution_id, notice_ref, learner_ref, guardian_ref,
          topic, message_summary, delivery_recorded, underlying_action_completed,
          authoritative_acceptance, recorded_by, recorded_at, guardian_verification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        notice.notice_ref,
        notice.learner_ref,
        notice.guardian_ref,
        notice.topic,
        summary,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now,
        guardianVerification
      );

      return Object.freeze({
        notice_ref: notice.notice_ref,
        learner_ref: notice.learner_ref,
        guardian_ref: notice.guardian_ref,
        topic: notice.topic,
        summary,
        delivery_recorded: true,
        underlying_action_completed: false,
        guardian_verification: guardianVerification,
        acknowledged: false,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Only the guardian the notice was addressed to can acknowledge it.
    // Acknowledgement is not completion of whatever the notice asked for.
    async acknowledgeFamilyNotice({ context, noticeRef, mode = "ONLINE" }) {
      assertScope(context);
      assertNonEmptyString(noticeRef, "noticeRef");
      if (String(mode).toUpperCase() !== "ONLINE") {
        throw new Error("OFFLINE_ACKNOWLEDGEMENT_FORBIDDEN: a notice acknowledgement must be recorded online.");
      }
      await authorize({ domainId: "family_communication", action: "family.acknowledge_family_notice", resourceRef: `notice:${noticeRef}`, context, mode: "ONLINE" });
      const notice = db.prepare(`
        SELECT * FROM family_notices WHERE tenant_id = ? AND institution_id = ? AND notice_ref = ?
      `).get(context.tenant_id, context.institution_id, noticeRef);
      if (!notice) throw new Error(`FAMILY_NOTICE_NOT_FOUND: ${noticeRef}`);
      if (notice.guardian_ref !== context.actor_ref) {
        throw new Error(`FAMILY_NOTICE_ACK_NOT_RECIPIENT: only ${noticeRef}'s recipient can acknowledge it.`);
      }
      let acknowledgedAt = notice.acknowledged_at;
      const replayed = Boolean(acknowledgedAt);
      if (!replayed) {
        acknowledgedAt = new Date().toISOString();
        db.prepare(`
          UPDATE family_notices SET acknowledged_by = ?, acknowledged_at = ?
          WHERE tenant_id = ? AND institution_id = ? AND notice_ref = ? AND acknowledged_at IS NULL
        `).run(context.actor_ref, acknowledgedAt, context.tenant_id, context.institution_id, noticeRef);
      }
      return Object.freeze({
        notice_ref: noticeRef,
        acknowledged: true,
        acknowledged_by: notice.acknowledged_by ?? context.actor_ref,
        acknowledged_at: acknowledgedAt,
        replayed,
        underlying_action_completed: Boolean(notice.underlying_action_completed),
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listFamilyNotices({ context, learnerRef }) {
      assertScope(context);
      assertNonEmptyString(learnerRef, "learnerRef");
      await authorize({ domainId: "family_communication", action: "family.list_family_notices", resourceRef: `learner:${learnerRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(learnerRef, "learnerRef");
      const rows = db.prepare(`
        SELECT * FROM family_notices
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC, notice_ref ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(
        rows.map((r) =>
          Object.freeze({
            ...r,
            delivery_recorded: Boolean(r.delivery_recorded),
            underlying_action_completed: Boolean(r.underlying_action_completed),
            authoritative_acceptance: Boolean(r.authoritative_acceptance),
          })
        )
      );
    },

    async recordParentalConsent({ context, consent, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(consent, ["recorded_at"], "consent");
      assertNonEmptyString(consent?.consent_id, "consent.consent_id");
      assertNonEmptyString(consent?.learner_ref, "consent.learner_ref");
      assertNonEmptyString(consent?.guardian_ref, "consent.guardian_ref");
      assertNonEmptyString(consent?.consent_scope, "consent.consent_scope");
      const status = String(consent.consent_status || "GRANTED").toUpperCase();
      if (!["GRANTED", "REVOKED", "PENDING"].includes(status)) {
        throw new Error(`INVALID_CONSENT_STATUS: Unsupported consent_status ${consent.consent_status}`);
      }

      await authorize({
        domainId: "family_communication",
        action: "family.record_parental_consent",
        resourceRef: `learner:${consent.learner_ref}`,
        context,
        mode,
      });
      const guardianVerification = await verifyGuardian(context, consent.learner_ref, consent.guardian_ref);

      const existing = db.prepare(`
        SELECT consent_id FROM parental_consents
        WHERE tenant_id = ? AND institution_id = ? AND consent_id = ?
      `).get(context.tenant_id, context.institution_id, consent.consent_id);
      if (existing) {
        throw new Error(`CONFLICT_ALREADY_EXISTS: Parental consent ${consent.consent_id} already exists; create a new record with supersedes_consent_id.`);
      }
      // A consent decision changes only by a new record that names the one it
      // replaces, for the same learner, guardian and scope. There is one chain per
      // learner, guardian and scope, so the current decision is never ambiguous.
      const namedPrior = typeof consent.supersedes_consent_id === "string" && consent.supersedes_consent_id.trim()
        ? consent.supersedes_consent_id.trim()
        : null;
      const heads = findConsentHeads(context, consent.learner_ref, consent.guardian_ref, consent.consent_scope);
      if (heads.length > 1) {
        throw new Error(`CONSENT_CHAIN_AMBIGUOUS: ${heads.map((h) => h.consent_id).join(", ")} are all current for this scope; resolve before recording more.`);
      }
      const head = heads[0] ?? null;
      if (namedPrior) {
        if (String(mode).toUpperCase() === "OFFLINE") {
          throw new Error("OFFLINE_CONSENT_CHANGE_FORBIDDEN: changing an existing consent decision must be recorded online.");
        }
        const prior = db.prepare(`
          SELECT * FROM parental_consents WHERE tenant_id = ? AND institution_id = ? AND consent_id = ?
        `).get(context.tenant_id, context.institution_id, namedPrior);
        if (!prior || prior.learner_ref !== consent.learner_ref || prior.guardian_ref !== consent.guardian_ref || prior.consent_scope !== consent.consent_scope) {
          throw new Error(`CONSENT_SUPERSESSION_INVALID: ${namedPrior} is not a consent for the same learner, guardian and scope.`);
        }
        if (!head || head.consent_id !== namedPrior) {
          throw new Error(`CONSENT_ALREADY_SUPERSEDED: ${namedPrior} is not the current decision; the current one is ${head?.consent_id ?? "none"}.`);
        }
      } else if (head) {
        throw new Error(`CONSENT_SUPERSESSION_REQUIRED: ${head.consent_id} is the current decision for this scope; name it in supersedes_consent_id.`);
      }

      const offlineMeta = await maybeQueueOffline({
        domainId: "family_communication",
        action: "family.record_parental_consent",
        payload: { ...consent, consent_status: status },
        mode,
      });

      const now = new Date().toISOString();
      const supersedesId = typeof consent.supersedes_consent_id === "string" && consent.supersedes_consent_id.trim()
        ? consent.supersedes_consent_id.trim()
        : null;

      db.prepare(`
        INSERT INTO parental_consents (
          tenant_id, institution_id, consent_id, learner_ref, guardian_ref,
          consent_scope, consent_status, supersedes_consent_id, authoritative_acceptance,
          recorded_by, recorded_at, guardian_verification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        consent.consent_id,
        consent.learner_ref,
        consent.guardian_ref,
        consent.consent_scope,
        status,
        supersedesId,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now,
        guardianVerification
      );

      return Object.freeze({
        consent_id: consent.consent_id,
        learner_ref: consent.learner_ref,
        guardian_ref: consent.guardian_ref,
        consent_scope: consent.consent_scope,
        consent_status: status,
        supersedes_consent_id: supersedesId,
        guardian_verification: guardianVerification,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Whether consent is in effect. Only a current, online-accepted GRANTED record
    // counts; pending, revoked, provisional or missing consent is not consent.
    async getEffectiveConsent({ context, learnerRef, guardianRef, consentScope }) {
      assertScope(context);
      assertNonEmptyString(learnerRef, "learnerRef");
      assertNonEmptyString(guardianRef, "guardianRef");
      assertNonEmptyString(consentScope, "consentScope");
      await authorize({ domainId: "family_communication", action: "family.read_effective_consent", resourceRef: `learner:${learnerRef}`, context, mode: "ONLINE" });
      const heads = findConsentHeads(context, learnerRef, guardianRef, consentScope);
      const ambiguous = heads.length > 1;
      const head = ambiguous ? null : heads[0] ?? null;
      const effective = Boolean(head && head.consent_status === "GRANTED" && head.authoritative_acceptance);
      return Object.freeze({
        learner_ref: learnerRef,
        guardian_ref: guardianRef,
        consent_scope: consentScope,
        consent_effective: effective,
        current_consent_id: head?.consent_id ?? null,
        current_status: ambiguous ? "AMBIGUOUS" : head?.consent_status ?? "NONE",
        ambiguous_consent_ids: Object.freeze(ambiguous ? heads.map((h) => h.consent_id) : []),
        provisional: Boolean(head && !head.authoritative_acceptance),
        guardian_verification: head?.guardian_verification ?? null,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listParentalConsents({ context, learnerRef }) {
      assertScope(context);
      assertNonEmptyString(learnerRef, "learnerRef");
      await authorize({ domainId: "family_communication", action: "family.list_parental_consents", resourceRef: `learner:${learnerRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(learnerRef, "learnerRef");
      const rows = db.prepare(`
        SELECT * FROM parental_consents
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC, consent_id ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    async logCaregiverConference({ context, conference, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(conference, ["recorded_at"], "conference");
      assertNonEmptyString(conference?.conference_id, "conference.conference_id");
      assertNonEmptyString(conference?.learner_ref, "conference.learner_ref");
      assertNonEmptyString(conference?.guardian_ref, "conference.guardian_ref");
      assertNonEmptyString(conference?.topic, "conference.topic");
      const educatorRef = typeof conference.educator_ref === "string" && conference.educator_ref.trim()
        ? conference.educator_ref.trim()
        : context.actor_ref;
      const summary = typeof conference.summary === "string" ? conference.summary : conference.topic;
      const scheduledAt = typeof conference.scheduled_at === "string" && conference.scheduled_at.trim()
        ? conference.scheduled_at.trim()
        : new Date().toISOString();

      await authorize({
        domainId: "family_communication",
        action: "family.log_caregiver_conference",
        resourceRef: `learner:${conference.learner_ref}`,
        context,
        mode,
      });

      const offlineMeta = await maybeQueueOffline({
        domainId: "family_communication",
        action: "family.log_caregiver_conference",
        payload: { ...conference, educator_ref: educatorRef },
        mode,
      });

      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO caregiver_conferences (
          tenant_id, institution_id, conference_id, learner_ref, guardian_ref,
          educator_ref, topic, summary, scheduled_at, authoritative_acceptance, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        conference.conference_id,
        conference.learner_ref,
        conference.guardian_ref,
        educatorRef,
        conference.topic,
        summary,
        scheduledAt,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        now
      );

      return Object.freeze({
        conference_id: conference.conference_id,
        learner_ref: conference.learner_ref,
        guardian_ref: conference.guardian_ref,
        educator_ref: educatorRef,
        topic: conference.topic,
        summary,
        scheduled_at: scheduledAt,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listCaregiverConferences({ context, learnerRef }) {
      assertScope(context);
      assertNonEmptyString(learnerRef, "learnerRef");
      await authorize({ domainId: "family_communication", action: "family.list_caregiver_conferences", resourceRef: `learner:${learnerRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(learnerRef, "learnerRef");
      const rows = db.prepare(`
        SELECT * FROM caregiver_conferences
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC, conference_id ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    close() {
      db.close();
    },
  });
}
