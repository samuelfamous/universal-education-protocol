// Real data sources for Institutional Console sections. Each provider reads
// through the owning domain's own authorized API and returns data scoped to the
// session's tenant and institution only. Sections without a source here stay
// NOT_IMPLEMENTED in the console.

function countBy(rows, key) {
  const counts = {};
  for (const row of rows) counts[row[key]] = (counts[row[key]] || 0) + 1;
  return counts;
}

export function createInstitutionalConsoleDataSources({ identityAndInstitutions = null, sharedServices = null } = {}) {
  const sources = {};

  if (typeof identityAndInstitutions?.listMemberships === "function") {
    sources.people_and_membership = async (scope, actor) => {
      const members = await identityAndInstitutions.listMemberships({ actor, ...scope });
      return {
        tenant_id: scope.tenant_id,
        institution_id: scope.institution_id,
        counts: { total: members.length, by_role: countBy(members, "role"), by_status: countBy(members, "status") },
        members: members.map((m) => ({ actor_id: m.actor_id, role: m.role, status: m.status, updated_at: m.updated_at })),
      };
    };
  }

  if (typeof identityAndInstitutions?.listAcademicTerms === "function") {
    sources.organizational_structure = async (scope, actor) => {
      const terms = await identityAndInstitutions.listAcademicTerms({ actor, ...scope });
      return {
        tenant_id: scope.tenant_id,
        institution_id: scope.institution_id,
        academic_terms: terms.map((t) => ({ ...t })),
      };
    };
  }

  if (typeof sharedServices?.audit?.listAuditEntries === "function") {
    sources.security_and_audit = async (scope) => {
      const entries = sharedServices.audit
        .listAuditEntries({ tenant_id: scope.tenant_id })
        .filter((e) => e.institution_id === scope.institution_id);
      return {
        tenant_id: scope.tenant_id,
        institution_id: scope.institution_id,
        counts: { total: entries.length, by_outcome: countBy(entries, "outcome") },
        entries: entries.map((e) => ({
          audit_id: e.audit_id,
          service_name: e.service_name,
          domain_id: e.domain_id,
          action: e.action,
          actor_ref: e.actor_ref,
          outcome: e.outcome,
          recorded_at: e.recorded_at,
        })),
      };
    };
  }

  return Object.freeze(sources);
}
