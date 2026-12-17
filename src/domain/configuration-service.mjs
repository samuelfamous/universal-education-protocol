// Stage 7.11 global configuration and localization.
//
// Configuration comes in four layers, from general to specific:
//   PLATFORM < JURISDICTION < TENANT < INSTITUTION
// The most specific value in effect wins, unless the key protects a safeguard
// or security control (see override rules below). Every value has an effective
// date and is kept as an append-only revision, so the value in force at any past
// moment can be reconstructed.
//
// The plan requires that configuration never overrides constitutional
// safeguards, security controls or mandatory institutional authority. Keys say
// how they may be overridden:
//   ANY            any allowed layer may set it; most specific wins.
//   PLATFORM_ONLY  only the platform layer may set it.
//   STRICTER_ONLY  lower layers may only make it stricter than the layers
//                  above them (by a numeric direction or an ordered list).
//   INSTITUTION_ONLY  only the institution itself may set it (its authority
//                  cannot be imposed by a jurisdiction or tenant layer).
// This module sets no configuration values itself.
import { DatabaseSync } from "node:sqlite";

export const CONFIG_LAYERS = Object.freeze(["PLATFORM", "JURISDICTION", "TENANT", "INSTITUTION"]);
export const CONFIG_OVERRIDE_RULES = Object.freeze(["ANY", "PLATFORM_ONLY", "STRICTER_ONLY", "INSTITUTION_ONLY"]);
export const CONFIG_VALUE_TYPES = Object.freeze(["string", "integer", "boolean", "enum", "locale", "timezone", "calendar"]);

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function validateValue(def, value) {
  switch (def.value_type) {
    case "string":
      return requireText(value, "value");
    case "integer":
      if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new Error("INVALID_FIELD: value must be an integer.");
      return value;
    case "boolean":
      if (typeof value !== "boolean") throw new Error("INVALID_FIELD: value must be true or false.");
      return value;
    case "enum":
      if (!def.allowed_values.includes(value)) throw new Error(`INVALID_FIELD: value must be one of ${def.allowed_values.join(", ")}.`);
      return value;
    case "locale": {
      let canonical;
      try {
        [canonical] = Intl.getCanonicalLocales(requireText(value, "value"));
      } catch {
        throw new Error(`INVALID_FIELD: ${value} is not a valid BCP 47 language tag.`);
      }
      return canonical;
    }
    case "timezone":
      try {
        return new Intl.DateTimeFormat("en", { timeZone: requireText(value, "value") }).resolvedOptions().timeZone;
      } catch {
        throw new Error(`INVALID_FIELD: ${value} is not an IANA time zone known to this runtime.`);
      }
    case "calendar":
      if (typeof Intl.supportedValuesOf !== "function" || !Intl.supportedValuesOf("calendar").includes(value)) {
        throw new Error(`INVALID_FIELD: ${value} is not a calendar system known to this runtime.`);
      }
      return value;
    default:
      throw new Error(`INVALID_FIELD: unknown value type ${def.value_type}.`);
  }
}

// Whether candidate is at least as strict as bound for a STRICTER_ONLY key.
function atLeastAsStrict(def, candidate, bound) {
  if (def.strictness === "LOWER_IS_STRICTER") return candidate <= bound;
  if (def.strictness === "HIGHER_IS_STRICTER") return candidate >= bound;
  if (def.strictness === "TRUE_IS_STRICTER") return candidate === true || bound === false;
  if (def.strictness === "ORDERED") return def.allowed_values.indexOf(candidate) >= def.allowed_values.indexOf(bound);
  return false;
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS configuration_keys (
      config_key TEXT PRIMARY KEY,
      value_type TEXT NOT NULL,
      allowed_values_json TEXT NOT NULL,
      override_rule TEXT NOT NULL,
      strictness TEXT,
      description TEXT NOT NULL,
      defined_by TEXT NOT NULL,
      defined_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS configuration_values (
      config_key TEXT NOT NULL,
      layer TEXT NOT NULL,
      scope_ref TEXT NOT NULL,
      revision INTEGER NOT NULL,
      value_json TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      reason TEXT NOT NULL,
      set_by TEXT NOT NULL,
      set_at TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (config_key, layer, scope_ref, revision)
    );

    CREATE TRIGGER IF NOT EXISTS trg_configuration_values_no_update
    BEFORE UPDATE ON configuration_values
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: configuration revisions are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_configuration_values_no_delete
    BEFORE DELETE ON configuration_values
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: configuration revisions cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_configuration_keys_fixed
    BEFORE UPDATE ON configuration_keys
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a configuration key definition cannot change.');
    END;
  `);
}

export function createConfigurationService({ dbPath = ":memory:", sharedServices = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);

  async function authorize(context, action, resourceRef) {
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "institution_governance",
        action,
        resource_ref: resourceRef,
        actor_context: {
          actor_ref: context.actor_ref,
          tenant_id: context.tenant_id ?? null,
          institution_id: context.institution_id ?? null,
          roles: Array.isArray(context.roles) ? context.roles : [],
          authenticated: true,
        },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
    return decision;
  }

  function loadKey(key) {
    const row = db.prepare("SELECT * FROM configuration_keys WHERE config_key = ?").get(key);
    if (!row) throw new Error(`CONFIG_KEY_UNKNOWN: ${key}`);
    return { ...row, allowed_values: JSON.parse(row.allowed_values_json) };
  }

  // The value of one layer and scope in force at a moment, or null.
  function layerValueAt(key, layer, scopeRef, atIso) {
    const row = db.prepare(`
      SELECT * FROM configuration_values
      WHERE config_key = ? AND layer = ? AND scope_ref = ? AND effective_from <= ?
      ORDER BY effective_from DESC, revision DESC LIMIT 1
    `).get(key, layer, scopeRef, atIso);
    return row ? { ...row, value: JSON.parse(row.value_json) } : null;
  }

  function scopesFor(target) {
    return [
      ["PLATFORM", "platform"],
      ["JURISDICTION", target.jurisdiction_code ?? null],
      ["TENANT", target.tenant_id ?? null],
      ["INSTITUTION", target.tenant_id && target.institution_id ? `${target.tenant_id}/${target.institution_id}` : null],
    ];
  }

  function resolveAt(def, target, atIso) {
    const chain = [];
    let effective = null;
    for (const [layer, scopeRef] of scopesFor(target)) {
      if (!scopeRef) continue;
      const v = layerValueAt(def.config_key, layer, scopeRef, atIso);
      if (!v) continue;
      let applied = true;
      let note = null;
      if (def.override_rule === "PLATFORM_ONLY" && layer !== "PLATFORM") { applied = false; note = "PLATFORM_ONLY"; }
      if (def.override_rule === "INSTITUTION_ONLY" && layer !== "INSTITUTION") { applied = false; note = "INSTITUTION_ONLY"; }
      if (def.override_rule === "STRICTER_ONLY" && effective && !atLeastAsStrict(def, v.value, effective.value)) {
        applied = false;
        note = "LESS_STRICT_THAN_HIGHER_LAYER";
      }
      chain.push(Object.freeze({ layer, scope_ref: scopeRef, value: v.value, revision: v.revision, effective_from: v.effective_from, applied, ignored_because: note }));
      if (applied) effective = { layer, scope_ref: scopeRef, value: v.value, revision: v.revision, effective_from: v.effective_from };
    }
    return { effective, chain };
  }

  return Object.freeze({
    // Keys are defined at platform level, with their type and override rule.
    async defineConfigurationKey({ context, definition }) {
      requireText(context?.actor_ref, "context.actor_ref");
      const key = requireText(definition?.key, "definition.key");
      if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(key)) throw new Error("INVALID_FIELD: key must be dotted lower-case, e.g. locale.default_language.");
      if (!CONFIG_VALUE_TYPES.includes(definition.value_type)) throw new Error(`INVALID_FIELD: value_type must be one of ${CONFIG_VALUE_TYPES.join(", ")}.`);
      if (!CONFIG_OVERRIDE_RULES.includes(definition.override_rule)) throw new Error(`INVALID_FIELD: override_rule must be one of ${CONFIG_OVERRIDE_RULES.join(", ")}.`);
      const allowed = definition.allowed_values ?? [];
      if (definition.value_type === "enum" && (!Array.isArray(allowed) || allowed.length === 0)) throw new Error("INVALID_FIELD: an enum key lists its allowed values.");
      let strictness = null;
      if (definition.override_rule === "STRICTER_ONLY") {
        strictness = definition.strictness;
        const fits = (definition.value_type === "integer" && ["LOWER_IS_STRICTER", "HIGHER_IS_STRICTER"].includes(strictness))
          || (definition.value_type === "boolean" && strictness === "TRUE_IS_STRICTER")
          || (definition.value_type === "enum" && strictness === "ORDERED");
        if (!fits) throw new Error("INVALID_FIELD: a STRICTER_ONLY key needs a strictness that fits its type (integer LOWER/HIGHER_IS_STRICTER, boolean TRUE_IS_STRICTER, enum ORDERED from least to most strict).");
      }
      const description = requireText(definition.description, "definition.description");
      await authorize(context, "config.define_key", `config_key:${key}`);
      if (db.prepare("SELECT 1 FROM configuration_keys WHERE config_key = ?").get(key)) throw new Error(`CONFIG_KEY_EXISTS: ${key}`);
      db.prepare(`
        INSERT INTO configuration_keys (config_key, value_type, allowed_values_json, override_rule, strictness, description, defined_by, defined_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(key, definition.value_type, JSON.stringify(allowed), definition.override_rule, strictness, description, context.actor_ref, new Date(now()).toISOString());
      return Object.freeze({ key, value_type: definition.value_type, override_rule: definition.override_rule, strictness, allowed_values: Object.freeze([...allowed]) });
    },

    // Sets a value for one layer and scope from an effective date. Backdating is
    // refused, so past decisions keep the configuration they were made under.
    async setConfigurationValue({ context, key, layer, scopeRef = null, value, effectiveFrom = null, reason }) {
      requireText(context?.actor_ref, "context.actor_ref");
      const def = loadKey(requireText(key, "key"));
      if (!CONFIG_LAYERS.includes(layer)) throw new Error(`INVALID_FIELD: layer must be one of ${CONFIG_LAYERS.join(", ")}.`);
      if (def.override_rule === "PLATFORM_ONLY" && layer !== "PLATFORM") throw new Error(`CONFIG_OVERRIDE_FORBIDDEN: ${key} can only be set at platform level.`);
      if (def.override_rule === "INSTITUTION_ONLY" && layer !== "INSTITUTION") throw new Error(`CONFIG_OVERRIDE_FORBIDDEN: ${key} is the institution's own decision.`);
      // The scope comes from the caller's context for tenant and institution layers.
      let scope;
      if (layer === "PLATFORM") scope = "platform";
      else if (layer === "JURISDICTION") scope = requireText(scopeRef, "scopeRef (jurisdiction code)");
      else if (layer === "TENANT") scope = requireText(context.tenant_id, "context.tenant_id");
      else scope = `${requireText(context.tenant_id, "context.tenant_id")}/${requireText(context.institution_id, "context.institution_id")}`;
      if (scopeRef !== null && layer !== "JURISDICTION" && scopeRef !== scope) {
        throw new Error(`CONFIG_SCOPE_MISMATCH: ${layer} values can only be set for the caller's own scope.`);
      }
      const normalized = validateValue(def, value);
      const why = requireText(reason, "reason");
      const nowMs = now();
      const fromMs = effectiveFrom === null ? nowMs : Date.parse(effectiveFrom);
      if (Number.isNaN(fromMs)) throw new Error("INVALID_FIELD: effectiveFrom must be a timestamp.");
      if (fromMs < nowMs) throw new Error("CONFIG_BACKDATING_FORBIDDEN: a configuration value cannot take effect in the past.");
      const fromIso = new Date(fromMs).toISOString();

      // A STRICTER_ONLY value cannot be weaker than what the layers above it hold
      // at the moment it takes effect. Only the layers above are consulted. The
      // resolver also ignores weaker values, so a later tightening above still wins.
      if (def.override_rule === "STRICTER_ONLY" && layer !== "PLATFORM") {
        const target = {
          jurisdiction_code: layer === "TENANT" || layer === "INSTITUTION" ? context.jurisdiction_code ?? null : null,
          tenant_id: layer === "INSTITUTION" ? context.tenant_id : null,
          institution_id: null,
        };
        const { effective } = resolveAt(def, target, fromIso);
        if (effective && !atLeastAsStrict(def, normalized, effective.value)) {
          throw new Error(`CONFIG_WEAKENING_FORBIDDEN: ${key} at ${layer} cannot be less strict than ${effective.layer} (${JSON.stringify(effective.value)}).`);
        }
      }

      const decision = await authorize(context, `config.set_${layer.toLowerCase()}_value`, `config:${key}:${layer}:${scope}`);
      const last = db.prepare("SELECT MAX(revision) AS r FROM configuration_values WHERE config_key = ? AND layer = ? AND scope_ref = ?").get(key, layer, scope);
      const revision = (last?.r ?? 0) + 1;
      db.prepare(`
        INSERT INTO configuration_values (config_key, layer, scope_ref, revision, value_json, effective_from, reason, set_by, set_at, evidence_ref)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(key, layer, scope, revision, JSON.stringify(normalized), fromIso, why, context.actor_ref, new Date(nowMs).toISOString(), decision?.evidence_ref ?? null);
      return Object.freeze({ key, layer, scope_ref: scope, revision, value: normalized, effective_from: fromIso });
    },

    // The value in force for a target at a moment, with how it was reached.
    async resolveConfiguration({ context, key, jurisdictionCode = null, asOf = null }) {
      requireText(context?.actor_ref, "context.actor_ref");
      requireText(context?.tenant_id, "context.tenant_id");
      const def = loadKey(requireText(key, "key"));
      const atMs = asOf === null ? now() : Date.parse(asOf);
      if (Number.isNaN(atMs)) throw new Error("INVALID_FIELD: asOf must be a timestamp.");
      await authorize(context, "config.resolve_value", `config:${key}`);
      const target = { jurisdiction_code: jurisdictionCode, tenant_id: context.tenant_id, institution_id: context.institution_id ?? null };
      const { effective, chain } = resolveAt(def, target, new Date(atMs).toISOString());
      return Object.freeze({
        key,
        as_of: new Date(atMs).toISOString(),
        configured: effective !== null,
        value: effective?.value ?? null,
        source_layer: effective?.layer ?? null,
        source_revision: effective?.revision ?? null,
        override_rule: def.override_rule,
        chain: Object.freeze(chain),
      });
    },

    close() {
      db.close();
    },
  });
}
