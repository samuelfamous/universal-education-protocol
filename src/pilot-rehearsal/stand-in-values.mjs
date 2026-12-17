// Test stand-ins for values that only a real pilot institution can supply
// (item 85).
//
// Samuel asked for stand-ins so the system can be exercised end to end now,
// with real values swapped in later. Every value here is invented for testing
// and is marked as such. Nothing here is a decision, an approval, a rating or
// evidence. Production refuses to load these values, and anything produced
// with them is classified as rehearsal, never as sign-off or evidence.
//
// To swap in real values, pass them to `loadPilotValues({ realValues })` in the
// same shape. Real values must not carry the stand-in marker.

export const STAND_IN_MARKER = "STAND_IN_NOT_REAL";
export const STAND_IN_BANNER = "TEST STAND-IN VALUES - NOT REAL - NOT A DECISION - NOT EVIDENCE - REPLACE BEFORE ANY PILOT";
export const REHEARSAL_CLASSIFICATION = "REHEARSAL_NOT_EVIDENCE";

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

export function assertStandInsAllowed(env = process.env) {
  if (env?.NODE_ENV === "production") {
    throw new Error("STAND_IN_VALUES_FORBIDDEN_IN_PRODUCTION: test stand-in values cannot be used in production. Supply the pilot institution's real values.");
  }
}

function standInValues() {
  return deepFreeze({
    marker: STAND_IN_MARKER,
    banner: STAND_IN_BANNER,
    tenant_id: "REHEARSAL_TEST_TENANT_000",
    institution_id: "REHEARSAL_TEST_INSTITUTION_000",
    // Role holders. Samuel decided owners by role (item 83); these stand in
    // for the people a pilot institution names.
    people: {
      security_lead: "rehearsal:person/security-lead",
      safeguarding_lead: "rehearsal:person/designated-safeguarding-lead",
      data_protection_officer: "rehearsal:person/data-protection-officer",
      service_owner: "rehearsal:person/service-owner",
      reliability_lead: "rehearsal:person/reliability-lead",
      attendance_lead: "rehearsal:person/attendance-lead",
      registrar: "rehearsal:person/registrar",
    },
    // Rating method decided in item 83: likelihood times impact. The scale
    // and ratings are stand-ins and are never written into the threat model.
    threat_ratings: {
      method: "likelihood x impact",
      scale: ["STAND_IN_LOW", "STAND_IN_MEDIUM", "STAND_IN_HIGH"],
      ratings: { "TH-07": "STAND_IN_HIGH", "TH-10": "STAND_IN_HIGH", "TH-11": "STAND_IN_HIGH", "TH-01": "STAND_IN_MEDIUM" },
    },
    // Item 83: safeguarding and child release get the strictest tier. The
    // numbers below are stand-ins, not targets.
    reliability: {
      service_id: "rehearsal-safeguarding-and-release",
      criticality: "STAND_IN_STRICTEST_TIER",
      sli: "safeguarding_command_success",
      data_class: "safeguarding_records",
      queue: "safeguarding-sync",
      objectives: [
        { kind: "SLO_TARGET", subject: "safeguarding_command_success", value: 0.999 },
        { kind: "RPO_MS", subject: "safeguarding_records", value: 60_000 },
        { kind: "RTO_MS", subject: "safeguarding_records", value: 900_000 },
        { kind: "QUEUE_BACKLOG_MAX", subject: "safeguarding-sync", value: 100 },
      ],
    },
    // Item 83: an outside party holds checkpoints, starting daily.
    checkpoint_anchor: { authority_ref: "rehearsal:anchor/test-witness", cadence: "daily (stand-in)" },
    // Item 83: only these three are candidates for an offline classification.
    offline_candidates: [
      { domain_id: "classroom_attendance", workflow: "record_attendance_mark", classification: "OFFLINE_CONDITIONAL", owner: "attendance_lead" },
      { domain_id: "child_safeguarding", workflow: "log_safeguarding_incident", classification: "OFFLINE_CONDITIONAL", owner: "safeguarding_lead" },
      { domain_id: "child_safeguarding", workflow: "record_pickup_handoff", classification: "OFFLINE_CONDITIONAL", owner: "safeguarding_lead" },
    ],
    // Item 83: start with the pilot institution's jurisdiction.
    jurisdiction: { code: "REHEARSAL-JURISDICTION-A" },
  });
}

// Returns the pilot values to use. Real values win; without them, stand-ins
// are returned outside production only.
export function loadPilotValues({ env = process.env, realValues = null } = {}) {
  if (realValues !== null) {
    if (typeof realValues !== "object" || JSON.stringify(realValues).includes(STAND_IN_MARKER) || JSON.stringify(realValues).includes("rehearsal:")) {
      throw new Error("PILOT_VALUES_INVALID: real pilot values must not contain stand-in markers.");
    }
    return deepFreeze(structuredClone(realValues));
  }
  if (env?.NODE_ENV === "production") {
    throw new Error("PILOT_VALUES_NOT_SUPPLIED: production needs the pilot institution's real values; stand-ins are refused.");
  }
  return standInValues();
}

export function isStandIn(values) {
  return values?.marker === STAND_IN_MARKER;
}

// An in-memory checkpoint holder standing in for the outside party. It keeps
// what it is sent so a rehearsal can check it, and it is refused in production.
export function createStandInAnchor({ env = process.env } = {}) {
  assertStandInsAllowed(env);
  const held = [];
  return Object.freeze({
    authority_ref: standInValues().checkpoint_anchor.authority_ref,
    stand_in: true,
    async publish({ checkpoint_id, digest, body }) {
      held.push(Object.freeze({ checkpoint_id, digest, body }));
      return { receipt_ref: `rehearsal:receipt/${held.length}`, digest };
    },
    held: () => held.slice(),
  });
}
