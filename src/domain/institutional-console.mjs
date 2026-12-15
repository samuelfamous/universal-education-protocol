// OmniEd Institutional Console (v1, read-only).
//
// Composes the institution-facing console sections defined in the master plan
// (OMNIED-MASTER-EXECUTION-001, section 6.3). Every section is authorized
// server-side, scoped to exactly one tenant and institution taken from the
// server-derived session, and fails closed. Sections without a real data source
// report NOT_IMPLEMENTED instead of placeholder values.

export const INSTITUTIONAL_CONSOLE_VERSION = "v1";

export const CONSOLE_SECTION_STATUS = Object.freeze({
  AVAILABLE: "AVAILABLE",
  NOT_IMPLEMENTED: "NOT_IMPLEMENTED",
  DENIED: "DENIED",
  UNAVAILABLE: "UNAVAILABLE",
});

export const CONSOLE_SECTIONS = Object.freeze([
  Object.freeze({ section_id: "overview", label: "Institutional Overview", domain_id: "institution_governance", action: "console.view_overview" }),
  Object.freeze({ section_id: "organizational_structure", label: "Organizational Structure", domain_id: "institution_governance", action: "console.view_structure" }),
  Object.freeze({ section_id: "people_and_membership", label: "People and Membership", domain_id: "identity_and_access", action: "console.view_membership" }),
  Object.freeze({ section_id: "governance_and_policy", label: "Governance and Policy", domain_id: "institution_governance", action: "console.view_governance" }),
  Object.freeze({ section_id: "domain_configuration", label: "Domain Configuration", domain_id: "institution_governance", action: "console.view_domain_configuration" }),
  Object.freeze({ section_id: "operational_status", label: "Operational Status", domain_id: "institutional_operations", action: "console.view_operational_status" }),
  Object.freeze({ section_id: "reporting", label: "Reporting", domain_id: "analytics_and_reporting", action: "console.view_reports" }),
  Object.freeze({ section_id: "integrations", label: "Institutional Integrations", domain_id: "integration_and_marketplace", action: "console.view_integrations" }),
  Object.freeze({ section_id: "security_and_audit", label: "Security and Audit", domain_id: "security_and_trust", action: "console.view_audit" }),
  Object.freeze({ section_id: "safeguarding", label: "Safeguarding", domain_id: "child_safeguarding", action: "console.view_safeguarding_summary" }),
]);

export const SAFEGUARDING_DETAIL_PERMISSION = Object.freeze({
  domain_id: "child_safeguarding",
  action: "safeguarding.view_case_details",
});

const PLATFORM_OPERATOR_TYPES = new Set(["PLATFORM_OPERATOR", "platform_operator"]);
const SECTION_INDEX = new Map(CONSOLE_SECTIONS.map((s) => [s.section_id, s]));

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function deny(reason) {
  return Object.freeze({ permitted: false, reason });
}

function classifyAuthorizationError(err) {
  const message = String(err?.message || "");
  if (message.includes("UEP_AUTHORIZATION_DENIED")) return "UEP_DENIED";
  if (message.includes("IDENTITY_VERIFICATION_FAILED") || message.includes("UNVERIFIED_ACTOR_CONTEXT")) {
    return "INSTITUTIONAL_CONTEXT_UNRESOLVED";
  }
  return "AUTHORIZATION_SERVICE_UNAVAILABLE";
}

function validateSession(session) {
  if (!session || typeof session !== "object") return "INSTITUTIONAL_CONTEXT_UNRESOLVED";
  if (session.authenticated !== true) return "UNAUTHENTICATED";
  if (PLATFORM_OPERATOR_TYPES.has(session.actor_type)) return "PLATFORM_OPERATOR_EXCLUDED";
  if (!nonEmpty(session.tenant_id) || !nonEmpty(session.institution_id) || !nonEmpty(session.actor_ref)) {
    return "INSTITUTIONAL_CONTEXT_UNRESOLVED";
  }
  return null;
}

export function createInstitutionalConsole({ sharedServices = null, dataSources = {}, nowFn = () => new Date().toISOString() } = {}) {
  const sources = Object.freeze({ ...(dataSources || {}) });

  async function authorize(session, { domain_id, action, resource_ref }) {
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      return deny("AUTHORIZATION_SERVICE_UNAVAILABLE");
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: domain_id,
        action,
        resource_ref,
        actor_context: {
          actor_ref: session.actor_ref,
          tenant_id: session.tenant_id,
          institution_id: session.institution_id,
          roles: Array.isArray(session.roles) ? session.roles.slice() : [],
          authenticated: true,
        },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      return deny(classifyAuthorizationError(err));
    }
    if (!decision || typeof decision !== "object" || decision.permitted !== true || decision.decision === "DENY") {
      return deny(decision?.reason ?? "UEP_DENIED");
    }
    const actor = decision.actor;
    if (!actor || actor.tenant_id !== session.tenant_id || actor.institution_id !== session.institution_id) {
      return deny("INSTITUTIONAL_CONTEXT_UNRESOLVED");
    }
    return Object.freeze({ permitted: true, evidence_ref: decision.evidence_ref ?? null });
  }

  function sectionResult(section, status, { reason = null, data = null, evidence_ref = null, redacted = false } = {}) {
    return Object.freeze({
      section_id: section.section_id,
      label: section.label,
      status,
      reason,
      redacted,
      evidence_ref,
      data,
    });
  }

  // Providers receive the session scope and the session actor, so the owning
  // domain can apply its own authorization as well.
  async function loadData(section, scope, session) {
    const provider = sources[section.section_id];
    if (typeof provider !== "function") return { status: CONSOLE_SECTION_STATUS.NOT_IMPLEMENTED };
    let data;
    try {
      data = await provider(Object.freeze({ ...scope }), session);
    } catch {
      return { status: CONSOLE_SECTION_STATUS.UNAVAILABLE, reason: "DATA_SOURCE_UNAVAILABLE" };
    }
    if (data === undefined || data === null) {
      return { status: CONSOLE_SECTION_STATUS.UNAVAILABLE, reason: "DATA_SOURCE_EMPTY_RESPONSE" };
    }
    if (typeof data === "object") {
      if (("tenant_id" in data && data.tenant_id !== scope.tenant_id) || ("institution_id" in data && data.institution_id !== scope.institution_id)) {
        return { status: CONSOLE_SECTION_STATUS.UNAVAILABLE, reason: "DATA_SOURCE_SCOPE_MISMATCH" };
      }
    }
    return { status: CONSOLE_SECTION_STATUS.AVAILABLE, data };
  }

  async function evaluateSection(session, section) {
    const scope = { tenant_id: session.tenant_id, institution_id: session.institution_id };
    const decision = await authorize(session, {
      domain_id: section.domain_id,
      action: section.action,
      resource_ref: `console:${session.institution_id}:${section.section_id}`,
    });
    if (!decision.permitted) {
      return sectionResult(section, CONSOLE_SECTION_STATUS.DENIED, { reason: decision.reason });
    }
    const loaded = await loadData(section, scope, Object.freeze({
      actor_ref: session.actor_ref,
      tenant_id: session.tenant_id,
      institution_id: session.institution_id,
      roles: Object.freeze(Array.isArray(session.roles) ? session.roles.slice() : []),
      authenticated: true,
    }));
    if (loaded.status !== CONSOLE_SECTION_STATUS.AVAILABLE) {
      return sectionResult(section, loaded.status, { reason: loaded.reason ?? null, evidence_ref: decision.evidence_ref });
    }

    if (section.section_id === "safeguarding") {
      const counts = loaded.data && typeof loaded.data.counts === "object" ? loaded.data.counts : null;
      if (!counts) {
        return sectionResult(section, CONSOLE_SECTION_STATUS.UNAVAILABLE, { reason: "SAFEGUARDING_COUNTS_MISSING", evidence_ref: decision.evidence_ref });
      }
      const detail = await authorize(session, {
        ...SAFEGUARDING_DETAIL_PERMISSION,
        resource_ref: `console:${session.institution_id}:safeguarding:details`,
      });
      if (!detail.permitted) {
        return sectionResult(section, CONSOLE_SECTION_STATUS.AVAILABLE, {
          data: Object.freeze({ counts: structuredClone(counts) }),
          redacted: true,
          reason: "SAFEGUARDING_DETAIL_PERMISSION_REQUIRED",
          evidence_ref: decision.evidence_ref,
        });
      }
      return sectionResult(section, CONSOLE_SECTION_STATUS.AVAILABLE, {
        data: Object.freeze({ counts: structuredClone(counts), records: structuredClone(loaded.data.records ?? []) }),
        evidence_ref: detail.evidence_ref ?? decision.evidence_ref,
      });
    }

    return sectionResult(section, CONSOLE_SECTION_STATUS.AVAILABLE, {
      data: structuredClone(loaded.data),
      evidence_ref: decision.evidence_ref,
    });
  }

  function deniedAll(reason) {
    return CONSOLE_SECTIONS.map((section) => sectionResult(section, CONSOLE_SECTION_STATUS.DENIED, { reason }));
  }

  return Object.freeze({
    listSections() {
      return CONSOLE_SECTIONS;
    },

    async resolveConsole({ session }) {
      const invalid = validateSession(session);
      const sections = invalid
        ? deniedAll(invalid)
        : await Promise.all(CONSOLE_SECTIONS.map((section) => evaluateSection(session, section)));
      return Object.freeze({
        console_version: INSTITUTIONAL_CONSOLE_VERSION,
        read_only: true,
        scope: invalid
          ? null
          : Object.freeze({ tenant_id: session.tenant_id, institution_id: session.institution_id, actor_ref: session.actor_ref }),
        context_status: invalid ?? "RESOLVED",
        generated_at: nowFn(),
        sections: Object.freeze(sections),
      });
    },

    // Direct access to one section (deep link or typed URL). Always re-authorized.
    async openSection({ session, sectionId }) {
      const section = SECTION_INDEX.get(sectionId);
      if (!section) {
        return Object.freeze({ section_id: sectionId ?? null, status: CONSOLE_SECTION_STATUS.DENIED, reason: "SECTION_NOT_FOUND", data: null });
      }
      const invalid = validateSession(session);
      if (invalid) return sectionResult(section, CONSOLE_SECTION_STATUS.DENIED, { reason: invalid });
      return evaluateSection(session, section);
    },
  });
}
