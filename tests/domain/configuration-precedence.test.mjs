import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConfigurationService } from "../../src/domain/index.mjs";

// Stage 7.11 (item 29): configuration layers, precedence, effective dates,
// localization values, and protection of safeguards and institutional authority.

const T0 = Date.parse("2027-01-01T00:00:00Z");
function build({ permit = () => true, dbPath = ":memory:", clock = { t: T0 } } = {}) {
  const sharedServices = {
    authorization: {
      async authorizeOperation(req) {
        return permit(req) ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${req.action}` } : { permitted: false, decision: "DENY", reason: "denied" };
      },
    },
  };
  return { svc: createConfigurationService({ dbPath, sharedServices, now: () => clock.t }), clock };
}

const platform = { actor_ref: "platform:governance" };
const ministry = { actor_ref: "jurisdiction:ng-admin" };
const tenantAdmin = { tenant_id: "t1", actor_ref: "staff:tenant-admin" };
const school = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:school-admin" };

async function defineKeys(svc) {
  await svc.defineConfigurationKey({ context: platform, definition: { key: "locale.default_language", value_type: "locale", override_rule: "ANY", description: "Default interface language." } });
  await svc.defineConfigurationKey({ context: platform, definition: { key: "locale.time_zone", value_type: "timezone", override_rule: "ANY", description: "Institution time zone." } });
  await svc.defineConfigurationKey({ context: platform, definition: { key: "locale.calendar", value_type: "calendar", override_rule: "ANY", description: "Calendar system for display." } });
  await svc.defineConfigurationKey({ context: platform, definition: { key: "security.session_max_minutes", value_type: "integer", override_rule: "STRICTER_ONLY", strictness: "LOWER_IS_STRICTER", description: "Longest session before re-authentication." } });
  await svc.defineConfigurationKey({ context: platform, definition: { key: "safeguarding.dual_review_required", value_type: "boolean", override_rule: "PLATFORM_ONLY", description: "Welfare holds need two reviewers." } });
  await svc.defineConfigurationKey({ context: platform, definition: { key: "institution.grading_scale", value_type: "enum", allowed_values: ["PERCENT", "LETTER", "WAEC_A1_F9"], override_rule: "INSTITUTION_ONLY", description: "The institution's grading scale." } });
}

test("the most specific layer wins, and the chain explains the result", async () => {
  const { svc } = build();
  await defineKeys(svc);
  await svc.setConfigurationValue({ context: platform, key: "locale.default_language", layer: "PLATFORM", value: "en", reason: "Platform default." });
  await svc.setConfigurationValue({ context: ministry, key: "locale.default_language", layer: "JURISDICTION", scopeRef: "NG-LA", value: "en-NG", reason: "Jurisdiction profile." });
  await svc.setConfigurationValue({ context: school, key: "locale.default_language", layer: "INSTITUTION", value: "yo-ng", reason: "Yoruba-medium school." });
  const r = await svc.resolveConfiguration({ context: school, key: "locale.default_language", jurisdictionCode: "NG-LA" });
  assert.equal(r.value, "yo-NG", "language tags are canonicalized");
  assert.equal(r.source_layer, "INSTITUTION");
  assert.deepEqual(r.chain.map((c) => c.layer), ["PLATFORM", "JURISDICTION", "INSTITUTION"]);
  const other = await svc.resolveConfiguration({ context: { ...school, institution_id: "i2" }, key: "locale.default_language", jurisdictionCode: "NG-LA" });
  assert.equal(other.value, "en-NG");
  const none = await svc.resolveConfiguration({ context: school, key: "locale.time_zone" });
  assert.equal(none.configured, false);
  assert.equal(none.value, null, "no value is invented");
});

test("values take effect on their date, cannot be backdated, and the past can be reconstructed", async () => {
  const { svc, clock } = build();
  await defineKeys(svc);
  await svc.setConfigurationValue({ context: school, key: "locale.time_zone", layer: "INSTITUTION", value: "Africa/Lagos", reason: "School location." });
  await assert.rejects(
    svc.setConfigurationValue({ context: school, key: "locale.time_zone", layer: "INSTITUTION", value: "UTC", effectiveFrom: "2026-12-01T00:00:00Z", reason: "x" }),
    /CONFIG_BACKDATING_FORBIDDEN/
  );
  await svc.setConfigurationValue({ context: school, key: "locale.time_zone", layer: "INSTITUTION", value: "Africa/Accra", effectiveFrom: "2027-02-01T00:00:00Z", reason: "Campus relocation." });
  assert.equal((await svc.resolveConfiguration({ context: school, key: "locale.time_zone" })).value, "Africa/Lagos");
  clock.t = Date.parse("2027-03-01T00:00:00Z");
  assert.equal((await svc.resolveConfiguration({ context: school, key: "locale.time_zone" })).value, "Africa/Accra");
  const past = await svc.resolveConfiguration({ context: school, key: "locale.time_zone", asOf: "2027-01-15T00:00:00Z" });
  assert.equal(past.value, "Africa/Lagos");
  assert.equal(past.source_revision, 1);
});

test("localization values are checked against the runtime's own locale, time zone and calendar data", async () => {
  const { svc } = build();
  await defineKeys(svc);
  await assert.rejects(svc.setConfigurationValue({ context: school, key: "locale.default_language", layer: "INSTITUTION", value: "not a tag!", reason: "x" }), /INVALID_FIELD/);
  await assert.rejects(svc.setConfigurationValue({ context: school, key: "locale.time_zone", layer: "INSTITUTION", value: "Mars/Olympus", reason: "x" }), /INVALID_FIELD/);
  await assert.rejects(svc.setConfigurationValue({ context: school, key: "locale.calendar", layer: "INSTITUTION", value: "made-up", reason: "x" }), /INVALID_FIELD/);
  const cal = await svc.setConfigurationValue({ context: school, key: "locale.calendar", layer: "INSTITUTION", value: "islamic-umalqura", reason: "Display Hijri dates." });
  assert.equal(cal.value, "islamic-umalqura");
});

test("security controls can only be made stricter below the platform", async () => {
  const { svc } = build();
  await defineKeys(svc);
  await svc.setConfigurationValue({ context: platform, key: "security.session_max_minutes", layer: "PLATFORM", value: 60, reason: "Platform security baseline." });
  await assert.rejects(
    svc.setConfigurationValue({ context: tenantAdmin, key: "security.session_max_minutes", layer: "TENANT", value: 240, reason: "Convenience." }),
    /CONFIG_WEAKENING_FORBIDDEN/
  );
  await svc.setConfigurationValue({ context: tenantAdmin, key: "security.session_max_minutes", layer: "TENANT", value: 30, reason: "Shared devices." });
  await assert.rejects(
    svc.setConfigurationValue({ context: school, key: "security.session_max_minutes", layer: "INSTITUTION", value: 45, reason: "x" }),
    /CONFIG_WEAKENING_FORBIDDEN: .*TENANT/
  );
  await svc.setConfigurationValue({ context: school, key: "security.session_max_minutes", layer: "INSTITUTION", value: 15, reason: "Exam halls." });
  assert.equal((await svc.resolveConfiguration({ context: school, key: "security.session_max_minutes" })).value, 15);
});

test("a later platform tightening overrides weaker values already set below it", async () => {
  const { svc, clock } = build();
  await defineKeys(svc);
  await svc.setConfigurationValue({ context: platform, key: "security.session_max_minutes", layer: "PLATFORM", value: 60, reason: "Baseline." });
  await svc.setConfigurationValue({ context: school, key: "security.session_max_minutes", layer: "INSTITUTION", value: 45, reason: "School choice." });
  await svc.setConfigurationValue({ context: platform, key: "security.session_max_minutes", layer: "PLATFORM", value: 20, effectiveFrom: "2027-02-01T00:00:00Z", reason: "Incident response." });
  clock.t = Date.parse("2027-02-02T00:00:00Z");
  const r = await svc.resolveConfiguration({ context: school, key: "security.session_max_minutes" });
  assert.equal(r.value, 20);
  assert.equal(r.source_layer, "PLATFORM");
  assert.equal(r.chain.find((c) => c.layer === "INSTITUTION").ignored_because, "LESS_STRICT_THAN_HIGHER_LAYER");
});

test("safeguards are platform-only and institutional authority is the institution's own", async () => {
  const { svc } = build();
  await defineKeys(svc);
  await assert.rejects(
    svc.setConfigurationValue({ context: school, key: "safeguarding.dual_review_required", layer: "INSTITUTION", value: false, reason: "Small school." }),
    /CONFIG_OVERRIDE_FORBIDDEN/
  );
  await assert.rejects(
    svc.setConfigurationValue({ context: ministry, key: "institution.grading_scale", layer: "JURISDICTION", scopeRef: "NG-LA", value: "LETTER", reason: "x" }),
    /CONFIG_OVERRIDE_FORBIDDEN/
  );
  await svc.setConfigurationValue({ context: school, key: "institution.grading_scale", layer: "INSTITUTION", value: "WAEC_A1_F9", reason: "Senior secondary." });
  await assert.rejects(
    svc.setConfigurationValue({ context: school, key: "institution.grading_scale", layer: "INSTITUTION", value: "GPA", reason: "x" }),
    /INVALID_FIELD/
  );
  await assert.rejects(
    svc.setConfigurationValue({ context: school, key: "institution.grading_scale", layer: "INSTITUTION", scopeRef: "t1/other-school", value: "LETTER", reason: "x" }),
    /CONFIG_SCOPE_MISMATCH/
  );
});

test("configuration is authorized per layer, keys are fixed, and history is append-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-config-"));
  const dbPath = path.join(dir, "cfg.sqlite");
  const { svc } = build({ dbPath, permit: (req) => req.action !== "config.set_jurisdiction_value" });
  await defineKeys(svc);
  await assert.rejects(svc.defineConfigurationKey({ context: platform, definition: { key: "locale.time_zone", value_type: "timezone", override_rule: "ANY", description: "dup" } }), /CONFIG_KEY_EXISTS/);
  await assert.rejects(svc.defineConfigurationKey({ context: platform, definition: { key: "x.y", value_type: "integer", override_rule: "STRICTER_ONLY", description: "no direction" } }), /INVALID_FIELD/);
  await assert.rejects(
    svc.setConfigurationValue({ context: ministry, key: "locale.default_language", layer: "JURISDICTION", scopeRef: "NG-LA", value: "en", reason: "x" }),
    /UEP_AUTHORIZATION_DENIED/
  );
  await assert.rejects(svc.setConfigurationValue({ context: school, key: "unknown.key", layer: "INSTITUTION", value: 1, reason: "x" }), /CONFIG_KEY_UNKNOWN/);
  await svc.setConfigurationValue({ context: school, key: "locale.time_zone", layer: "INSTITUTION", value: "Africa/Lagos", reason: "x" });
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("UPDATE configuration_values SET value_json = '\"UTC\"'"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM configuration_values"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("UPDATE configuration_keys SET override_rule = 'ANY'"), /APPEND_ONLY_VIOLATION/);
  db.close();
  const none = createConfigurationService({});
  await assert.rejects(none.defineConfigurationKey({ context: platform, definition: { key: "a.b", value_type: "string", override_rule: "ANY", description: "d" } }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});
