import {
  OMNIED_CANONICAL_PRODUCT_DOMAINS,
  createOmniEdDomainCatalog,
} from "./omnied-domain-catalog.mjs";

export const MATURITY_LEVELS = Object.freeze({
  CONTRACT_ONLY: "CONTRACT_ONLY",
  PERSISTENCE_BACKED: "PERSISTENCE_BACKED",
  WORKFLOW_VERIFIED: "WORKFLOW_VERIFIED",
  INSTITUTION_PILOT_READY: "INSTITUTION_PILOT_READY",
});

const MATURITY_ORDER = Object.freeze([
  MATURITY_LEVELS.CONTRACT_ONLY,
  MATURITY_LEVELS.PERSISTENCE_BACKED,
  MATURITY_LEVELS.WORKFLOW_VERIFIED,
  MATURITY_LEVELS.INSTITUTION_PILOT_READY,
]);

export const REQUIRED_EVIDENCE_BY_LEVEL = Object.freeze({
  [MATURITY_LEVELS.CONTRACT_ONLY]: Object.freeze([
    "domain_contract_registered",
    "namespace_isolation_verified",
  ]),
  [MATURITY_LEVELS.PERSISTENCE_BACKED]: Object.freeze([
    "domain_contract_registered",
    "namespace_isolation_verified",
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
  ]),
  [MATURITY_LEVELS.WORKFLOW_VERIFIED]: Object.freeze([
    "domain_contract_registered",
    "namespace_isolation_verified",
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
    "shared_services_wired",
    "offline_sync_and_low_data_verified",
    "domain_acceptance_tests_passing",
  ]),
  [MATURITY_LEVELS.INSTITUTION_PILOT_READY]: Object.freeze([
    "domain_contract_registered",
    "namespace_isolation_verified",
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
    "shared_services_wired",
    "offline_sync_and_low_data_verified",
    "domain_acceptance_tests_passing",
    "external_institution_signoff",
  ]),
});

export function createImplementationMaturityRegistry(initialEvidence = {}) {
  const catalog = createOmniEdDomainCatalog();
  const runtimeModules = catalog.listDomains();
  const evidenceByModule = new Map();

  for (const mod of runtimeModules) {
    const provided = Array.isArray(initialEvidence[mod.domain_id])
      ? initialEvidence[mod.domain_id]
      : [];
    const base = new Set([
      "domain_contract_registered",
      "namespace_isolation_verified",
      ...provided,
    ]);
    evidenceByModule.set(mod.domain_id, base);
  }

  function recordEvidence(runtimeDomainId, evidenceKeys = []) {
    const set = evidenceByModule.get(runtimeDomainId);
    if (!set) {
      throw new Error(`UNKNOWN_RUNTIME_DOMAIN: ${runtimeDomainId}`);
    }
    for (const key of evidenceKeys) {
      if (typeof key !== "string" || key.trim().length === 0) {
        throw new Error("INVALID_EVIDENCE_KEY: Evidence key must be a non-empty string.");
      }
      set.add(key);
    }
    return evaluateRuntimeModule(runtimeDomainId);
  }

  function evaluateRuntimeModule(runtimeDomainId) {
    const mod = runtimeModules.find((m) => m.domain_id === runtimeDomainId);
    if (!mod) {
      throw new Error(`UNKNOWN_RUNTIME_DOMAIN: ${runtimeDomainId}`);
    }
    const satisfied = evidenceByModule.get(runtimeDomainId) || new Set();
    let achieved = MATURITY_LEVELS.CONTRACT_ONLY;

    for (const level of MATURITY_ORDER) {
      const reqs = REQUIRED_EVIDENCE_BY_LEVEL[level];
      const allMet = reqs.every((r) => satisfied.has(r));
      if (allMet) {
        achieved = level;
      } else {
        break;
      }
    }

    const nextIdx = MATURITY_ORDER.indexOf(achieved) + 1;
    const nextLevel = nextIdx < MATURITY_ORDER.length ? MATURITY_ORDER[nextIdx] : null;
    const missingForNext = nextLevel
      ? REQUIRED_EVIDENCE_BY_LEVEL[nextLevel].filter((r) => !satisfied.has(r))
      : [];

    return Object.freeze({
      runtime_domain_id: mod.domain_id,
      canonical_domain_id: mod.canonical_domain_id,
      catalog_status: mod.implementation_status,
      achieved_maturity: achieved,
      pilot_ready: achieved === MATURITY_LEVELS.INSTITUTION_PILOT_READY,
      satisfied_evidence: Object.freeze([...satisfied]),
      next_maturity_target: nextLevel,
      missing_evidence_for_next: Object.freeze(missingForNext),
    });
  }

  function evaluateCanonicalDomain(canonicalDomainId) {
    const canonical = OMNIED_CANONICAL_PRODUCT_DOMAINS.find(
      (d) => d.canonical_domain_id === canonicalDomainId
    );
    if (!canonical) {
      throw new Error(`UNKNOWN_CANONICAL_DOMAIN: ${canonicalDomainId}`);
    }
    const assignedIds = runtimeModules
      .filter((m) => m.canonical_domain_id === canonicalDomainId)
      .map((m) => m.domain_id);
    const modules = assignedIds.map((id) => evaluateRuntimeModule(id));

    let minIdx = MATURITY_ORDER.length - 1;
    for (const m of modules) {
      const idx = MATURITY_ORDER.indexOf(m.achieved_maturity);
      if (idx < minIdx) minIdx = idx;
    }
    const achieved = modules.length > 0 ? MATURITY_ORDER[minIdx] : MATURITY_LEVELS.CONTRACT_ONLY;

    return Object.freeze({
      canonical_domain_id: canonical.canonical_domain_id,
      title: canonical.title,
      achieved_maturity: achieved,
      pilot_ready: achieved === MATURITY_LEVELS.INSTITUTION_PILOT_READY,
      runtime_modules: Object.freeze(modules),
    });
  }

  function generateHonestReadinessReport() {
    const canonicalReports = OMNIED_CANONICAL_PRODUCT_DOMAINS.map((d) =>
      evaluateCanonicalDomain(d.canonical_domain_id)
    );
    const runtimeReports = runtimeModules.map((m) =>
      evaluateRuntimeModule(m.domain_id)
    );

    const summary = {
      total_canonical_domains: canonicalReports.length,
      total_runtime_modules: runtimeReports.length,
      by_maturity: {
        CONTRACT_ONLY: runtimeReports.filter((r) => r.achieved_maturity === MATURITY_LEVELS.CONTRACT_ONLY).length,
        PERSISTENCE_BACKED: runtimeReports.filter((r) => r.achieved_maturity === MATURITY_LEVELS.PERSISTENCE_BACKED).length,
        WORKFLOW_VERIFIED: runtimeReports.filter((r) => r.achieved_maturity === MATURITY_LEVELS.WORKFLOW_VERIFIED).length,
        INSTITUTION_PILOT_READY: runtimeReports.filter((r) => r.achieved_maturity === MATURITY_LEVELS.INSTITUTION_PILOT_READY).length,
      },
      any_pilot_ready: runtimeReports.some((r) => r.pilot_ready),
    };

    return Object.freeze({
      api_version: "v1",
      summary: Object.freeze(summary),
      canonical_domains: Object.freeze(canonicalReports),
      runtime_modules: Object.freeze(runtimeReports),
    });
  }

  return Object.freeze({
    recordEvidence,
    evaluateRuntimeModule,
    evaluateCanonicalDomain,
    generateHonestReadinessReport,
  });
}

export const PHASE_39_VERIFIED_RUNTIME_DOMAINS = Object.freeze([
  "identity_and_access",
  "institution_governance",
  "teaching_and_curriculum",
  "classroom_attendance",
  "learning_progress",
  "assessment",
  "learner_records",
  "credentials_and_certification",
  "child_safeguarding",
]);

export function createPhase39VerifiedMaturityRegistry({ externalSignoffs = {} } = {}) {
  const workflowVerifiedEvidence = [
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
    "shared_services_wired",
    "offline_sync_and_low_data_verified",
    "domain_acceptance_tests_passing",
  ];

  const initialEvidence = {};
  for (const domainId of PHASE_39_VERIFIED_RUNTIME_DOMAINS) {
    const signoffs = Array.isArray(externalSignoffs[domainId])
      ? externalSignoffs[domainId].filter((s) => s === "external_institution_signoff")
      : [];
    initialEvidence[domainId] = [...workflowVerifiedEvidence, ...signoffs];
  }

  return createImplementationMaturityRegistry(initialEvidence);
}

export const PHASE_40_VERIFIED_RUNTIME_DOMAINS = Object.freeze([
  ...PHASE_39_VERIFIED_RUNTIME_DOMAINS,
  "security_and_trust",
  "resources_and_content",
  "institutional_operations",
  "family_communication",
  "laboratories_and_practical_learning",
  "finance_and_bursary",
  "collaboration",
  "analytics_and_reporting",
  "ai_learning_companion",
  "integration_and_marketplace",
]);

export function createPhase40VerifiedMaturityRegistry({ externalSignoffs = {} } = {}) {
  const workflowVerifiedEvidence = [
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
    "shared_services_wired",
    "offline_sync_and_low_data_verified",
    "domain_acceptance_tests_passing",
  ];

  const initialEvidence = {};
  for (const domainId of PHASE_40_VERIFIED_RUNTIME_DOMAINS) {
    const signoffs = Array.isArray(externalSignoffs[domainId])
      ? externalSignoffs[domainId].filter((s) => s === "external_institution_signoff")
      : [];
    initialEvidence[domainId] = [...workflowVerifiedEvidence, ...signoffs];
  }

  return createImplementationMaturityRegistry(initialEvidence);
}
