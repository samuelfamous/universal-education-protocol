export const OWNERSHIP_ASSESSMENT = Object.freeze({
  INVALID: "INVALID",
  REQUIRES_TRUSTED_VERIFICATION: "REQUIRES_TRUSTED_VERIFICATION"
});

const nonEmpty = (value) =>
  typeof value === "string" && value.trim().length > 0;

export function assessEventOwnership(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return Object.freeze({
      status: OWNERSHIP_ASSESSMENT.INVALID,
      errors: Object.freeze(["Event must be an object."]),
      verification_requirements: Object.freeze([])
    });
  }

  const errors = [];
  const requirements = [];

  if (!nonEmpty(event.tenant_id)) {
    errors.push("tenant_id is required.");
  } else {
    requirements.push(
      "Verify tenant_id against trusted server-side tenant context."
    );
  }

  if (event.record_scope === "institution_scoped") {
    if (!nonEmpty(event.record_owner_institution_id)) {
      errors.push(
        "Institution-scoped events require record_owner_institution_id."
      );
    } else {
      requirements.push(
        "Verify record owner institutional identity and authority."
      );
    }

    if (!nonEmpty(event.origin_institution_id)) {
      errors.push(
        "Institution-scoped events require origin_institution_id."
      );
    } else {
      requirements.push(
        "Verify originating institution and its authority."
      );
    }
  } else if (event.record_scope === "platform_system_scoped") {
    if (!nonEmpty(event.platform_system_scope)) {
      errors.push(
        "Platform/system-scoped events require platform_system_scope."
      );
    }
  } else {
    errors.push("record_scope is unsupported.");
  }

  if (nonEmpty(event.actor_institution_context)) {
    requirements.push(
      "Verify actor membership, role, delegation, and authority in the stated institutional context."
    );
  }

  if (nonEmpty(event.target_record_owner_institution_id)) {
    requirements.push(
      "Verify target resource ownership and actor authority for the requested operation."
    );
  }

  const status = errors.length
    ? OWNERSHIP_ASSESSMENT.INVALID
    : OWNERSHIP_ASSESSMENT.REQUIRES_TRUSTED_VERIFICATION;

  return Object.freeze({
    status,
    errors: Object.freeze(errors),
    verification_requirements: Object.freeze(requirements)
  });
}
