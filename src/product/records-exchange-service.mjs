import {
  EXCHANGE_LIFECYCLE_STATES,
  validateSyntheticRecordExchangeInput,
} from "./records-exchange-domain.mjs";

const LEGAL_TRANSITIONS = Object.freeze({
  DISPATCHED: ["RECEIVED", "QUARANTINED"],
  RECEIVED: ["VALIDATED", "QUARANTINED", "UNMATCHED_HOLD", "CONFLICT_HOLD"],
  VALIDATED: ["MATCHED", "UNMATCHED_HOLD", "CONFLICT_HOLD"],
  MATCHED: ["EVALUATION_REQUESTED", "RECONCILED"],
  EVALUATION_REQUESTED: ["RECONCILED"],
  QUARANTINED: ["VALIDATED", "UNMATCHED_HOLD"],
  UNMATCHED_HOLD: ["MATCHED"],
  CONFLICT_HOLD: ["VALIDATED"],
  RECONCILED: [],
});

export class RecordsExchangeService {
  constructor({ clock = () => new Date().toISOString() } = {}) {
    this.clock = clock;
    this.institutions = new Map();
    this.trustRelationships = new Map();
    this.exchanges = new Map();
    this.logicalRecordIndex = new Map();
    this.exceptions = new Map();
    this.auditLedger = [];
  }

  _recordAudit({ tenantId, actorId, action, targetId, evidenceRef, outcome, details = {} }) {
    const entry = Object.freeze({
      auditId: "AUD-" + String(this.auditLedger.length + 1).padStart(5, "0"),
      timestamp: this.clock(),
      tenantId,
      actorId,
      action,
      targetId,
      evidenceRef,
      outcome,
      details: Object.freeze({ ...details }),
    });
    this.auditLedger.push(entry);
    return entry;
  }

  _assertActorTenant(actor, tenantId) {
    if (!actor || typeof actor.actorId !== "string" || !actor.actorId.trim()) {
      throw new Error("UNAUTHENTICATED_ACTOR: Trusted actor identity required");
    }
    if (actor.tenantId !== tenantId) {
      throw new Error("TENANT_ISOLATION_VIOLATION: Actor cannot access another tenant");
    }
  }

  registerInstitution({ actor, tenantId, institutionId, legalName, domain, sisType, supportedChannels = [] }) {
    this._assertActorTenant(actor, tenantId);
    if (!actor.roles?.includes("PLATFORM_ADMIN") && !actor.roles?.includes("INSTITUTION_ONBOARDER")) {
      throw new Error("AUTHORIZATION_DENIED: Insufficient role to register institution");
    }
    const key = tenantId + ":" + institutionId;
    if (this.institutions.has(key)) {
      throw new Error("DUPLICATE_INSTITUTION: " + institutionId + " already registered in tenant");
    }
    const record = {
      tenantId,
      institutionId,
      legalName,
      domain,
      sisType,
      supportedChannels: [...supportedChannels],
      status: "PROVISIONAL",
      registeredBy: actor.actorId,
      verifiedBy: null,
      registeredAt: this.clock(),
      verifiedAt: null,
    };
    this.institutions.set(key, record);
    this._recordAudit({
      tenantId,
      actorId: actor.actorId,
      action: "INSTITUTION_REGISTERED",
      targetId: institutionId,
      evidenceRef: "ONBOARD-" + institutionId,
      outcome: "PROVISIONAL",
      details: { legalName, domain, sisType },
    });
    return structuredClone(record);
  }

  verifyInstitution({ actor, tenantId, institutionId, verificationEvidenceRef }) {
    this._assertActorTenant(actor, tenantId);
    if (!actor.roles?.includes("PLATFORM_ADMIN") && !actor.roles?.includes("GOVERNANCE_VERIFIER")) {
      throw new Error("AUTHORIZATION_DENIED: Insufficient role to verify institution");
    }
    if (!verificationEvidenceRef || typeof verificationEvidenceRef !== "string") {
      throw new Error("EVIDENCE_REQUIRED: Verification evidence reference is required");
    }
    const key = tenantId + ":" + institutionId;
    const inst = this.institutions.get(key);
    if (!inst) {
      throw new Error("INSTITUTION_NOT_FOUND: " + institutionId);
    }
    if (inst.registeredBy === actor.actorId) {
      throw new Error("SELF_APPROVAL_FORBIDDEN: An institution cannot verify or authorize itself");
    }
    inst.status = "ACTIVE";
    inst.verifiedBy = actor.actorId;
    inst.verifiedAt = this.clock();
    this._recordAudit({
      tenantId,
      actorId: actor.actorId,
      action: "INSTITUTION_VERIFIED",
      targetId: institutionId,
      evidenceRef: verificationEvidenceRef,
      outcome: "ACTIVE",
      details: { registeredBy: inst.registeredBy },
    });
    return structuredClone(inst);
  }

  establishTrustRelationship({
    actor,
    tenantId,
    issuerInstitutionId,
    recipientInstitutionId,
    allowedRecordTypes,
    governanceApprovalRef,
  }) {
    this._assertActorTenant(actor, tenantId);
    if (!actor.roles?.includes("GOVERNANCE_VERIFIER") && !actor.roles?.includes("PLATFORM_ADMIN")) {
      throw new Error("AUTHORIZATION_DENIED: Governance authority required for trust relationship");
    }
    if (issuerInstitutionId === recipientInstitutionId) {
      throw new Error("SELF_TRUST_FORBIDDEN: Institution cannot establish trust with itself");
    }
    if (!governanceApprovalRef) {
      throw new Error("EVIDENCE_REQUIRED: governanceApprovalRef is required");
    }
    const issuer = this.institutions.get(tenantId + ":" + issuerInstitutionId);
    const recipient = this.institutions.get(tenantId + ":" + recipientInstitutionId);
    if (!issuer || issuer.status !== "ACTIVE") {
      throw new Error("UNTRUSTED_ISSUER: " + issuerInstitutionId + " must be ACTIVE");
    }
    if (!recipient || recipient.status !== "ACTIVE") {
      throw new Error("UNTRUSTED_RECIPIENT: " + recipientInstitutionId + " must be ACTIVE");
    }
    if (issuer.verifiedBy === actor.actorId && issuer.registeredBy === actor.actorId) {
      throw new Error("SELF_APPROVAL_FORBIDDEN: Independent governance signoff required");
    }

    const trustKey = tenantId + ":" + issuerInstitutionId + "->" + recipientInstitutionId;
    const trust = {
      trustId: "TRUST-" + issuerInstitutionId + "-" + recipientInstitutionId,
      tenantId,
      issuerInstitutionId,
      recipientInstitutionId,
      allowedRecordTypes: [...allowedRecordTypes],
      status: "ACTIVE",
      governanceApprovalRef,
      approvedBy: actor.actorId,
      approvedAt: this.clock(),
    };
    this.trustRelationships.set(trustKey, trust);
    this._recordAudit({
      tenantId,
      actorId: actor.actorId,
      action: "TRUST_RELATIONSHIP_ESTABLISHED",
      targetId: trust.trustId,
      evidenceRef: governanceApprovalRef,
      outcome: "ACTIVE",
      details: { issuerInstitutionId, recipientInstitutionId, allowedRecordTypes },
    });
    return structuredClone(trust);
  }

  submitRecordExchange({ actor, payload }) {
    const validated = validateSyntheticRecordExchangeInput(payload);
    this._assertActorTenant(actor, validated.tenantId);

    if (actor.institutionId !== validated.issuerInstitutionId && !actor.roles?.includes("EXCHANGE_RELAY")) {
      throw new Error("ISSUER_SCOPE_MISMATCH: Actor is not authorized to submit on behalf of issuer institution");
    }

    const exchangeKey = validated.tenantId + ":" + validated.exchangeId;
    if (this.exchanges.has(exchangeKey)) {
      throw new Error("DUPLICATE_EXCHANGE_ID: " + validated.exchangeId + " already exists");
    }

    const trustKey = validated.tenantId + ":" + validated.issuerInstitutionId + "->" + validated.recipientInstitutionId;
    const trust = this.trustRelationships.get(trustKey);
    if (!trust || trust.status !== "ACTIVE") {
      throw new Error("TRUST_RELATIONSHIP_REQUIRED: No active bilateral trust between " + validated.issuerInstitutionId + " and " + validated.recipientInstitutionId);
    }
    if (!trust.allowedRecordTypes.includes(validated.recordType)) {
      throw new Error("RECORD_TYPE_NOT_AUTHORIZED: " + validated.recordType + " not permitted under " + trust.trustId);
    }

    const logicalKey = validated.tenantId + ":" + validated.issuerInstitutionId + ":" + validated.recipientInstitutionId + ":" + validated.syntheticLearnerToken + ":" + validated.recordType;
    const priorLogical = this.logicalRecordIndex.get(logicalKey);

    let state = "VALIDATED";
    let exceptionCreated = null;
    const history = [
      { state: "DISPATCHED", at: validated.occurredAt, actorId: actor.actorId, note: "Dispatched via " + validated.intakeChannel },
      { state: "RECEIVED", at: this.clock(), actorId: "system:uep-gateway", note: "Envelope received and schema validated" },
    ];

    if (!validated.provenanceVerified) {
      state = "QUARANTINED";
      history.push({ state: "QUARANTINED", at: this.clock(), actorId: "system:provenance-guard", note: "Unverified provenance reference; quarantined fail-closed" });
      exceptionCreated = this._createException({
        tenantId: validated.tenantId,
        exchangeId: validated.exchangeId,
        type: "PROVENANCE_UNVERIFIED",
        severity: "HIGH",
        summary: "Provenance reference " + validated.provenanceRef + " could not be cryptographically verified",
      });
    } else if (priorLogical) {
      if (priorLogical.canonicalDigest === validated.canonicalDigest) {
        state = "QUARANTINED";
        history.push({
          state: "QUARANTINED",
          at: this.clock(),
          actorId: "system:reconciler",
          note: "Cross-channel duplicate of " + priorLogical.primaryExchangeId + " (" + priorLogical.channel + " -> " + validated.intakeChannel + ")",
        });
        exceptionCreated = this._createException({
          tenantId: validated.tenantId,
          exchangeId: validated.exchangeId,
          type: "CROSS_CHANNEL_DUPLICATE",
          severity: "MEDIUM",
          summary: "Duplicate " + validated.recordType + " received via " + validated.intakeChannel + "; matches baseline " + priorLogical.primaryExchangeId,
        });
      } else {
        state = "CONFLICT_HOLD";
        history.push({
          state: "CONFLICT_HOLD",
          at: this.clock(),
          actorId: "system:reconciler",
          note: "Integrity conflict with baseline " + priorLogical.primaryExchangeId + ": canonical digest mismatch",
        });
        exceptionCreated = this._createException({
          tenantId: validated.tenantId,
          exchangeId: validated.exchangeId,
          type: "INTEGRITY_CONFLICT",
          severity: "CRITICAL",
          summary: "Conflicting record content for " + validated.syntheticLearnerToken + " vs baseline " + priorLogical.primaryExchangeId,
        });
      }
    } else if (!validated.matchedToSyntheticProfile) {
      state = "UNMATCHED_HOLD";
      history.push({
        state: "UNMATCHED_HOLD",
        at: this.clock(),
        actorId: "system:matcher",
        note: "Synthetic learner token " + validated.syntheticLearnerToken + " requires manual registrar association",
      });
      exceptionCreated = this._createException({
        tenantId: validated.tenantId,
        exchangeId: validated.exchangeId,
        type: "UNMATCHED_LEARNER_TOKEN",
        severity: "MEDIUM",
        summary: "No automatic student association for " + validated.syntheticLearnerToken,
      });
    } else {
      history.push({
        state: "VALIDATED",
        at: this.clock(),
        actorId: "system:uep-policy",
        note: "Provenance verified and baseline identity established",
      });
      this.logicalRecordIndex.set(logicalKey, {
        primaryExchangeId: validated.exchangeId,
        canonicalDigest: validated.canonicalDigest,
        channel: validated.intakeChannel,
      });
    }

    const record = {
      ...validated,
      trustId: trust.trustId,
      state,
      exceptionId: exceptionCreated ? exceptionCreated.exceptionId : null,
      submittedBy: actor.actorId,
      createdAt: this.clock(),
      updatedAt: this.clock(),
      academicDecisionMade: false,
      history,
    };

    this.exchanges.set(exchangeKey, record);
    this._recordAudit({
      tenantId: validated.tenantId,
      actorId: actor.actorId,
      action: "RECORD_EXCHANGE_SUBMITTED",
      targetId: validated.exchangeId,
      evidenceRef: validated.provenanceRef,
      outcome: state,
      details: {
        issuerInstitutionId: validated.issuerInstitutionId,
        recipientInstitutionId: validated.recipientInstitutionId,
        intakeChannel: validated.intakeChannel,
        canonicalDigest: validated.canonicalDigest,
      },
    });

    return structuredClone(record);
  }

  _createException({ tenantId, exchangeId, type, severity, summary }) {
    const exceptionId = "EXC-" + String(this.exceptions.size + 1).padStart(4, "0");
    const exc = {
      exceptionId,
      tenantId,
      exchangeId,
      type,
      severity,
      summary,
      status: "OPEN",
      createdAt: this.clock(),
      resolvedAt: null,
      resolvedBy: null,
      resolutionAction: null,
      resolutionEvidenceRef: null,
    };
    this.exceptions.set(tenantId + ":" + exceptionId, exc);
    return exc;
  }

  advanceLifecycle({ actor, tenantId, exchangeId, nextState, evidenceRef, note = "" }) {
    this._assertActorTenant(actor, tenantId);
    if (!EXCHANGE_LIFECYCLE_STATES.includes(nextState)) {
      throw new Error("INVALID_LIFECYCLE_STATE: " + nextState);
    }
    if (!evidenceRef || typeof evidenceRef !== "string") {
      throw new Error("EVIDENCE_REQUIRED: Lifecycle transition requires an authorization evidence reference");
    }

    const record = this.exchanges.get(tenantId + ":" + exchangeId);
    if (!record) {
      throw new Error("EXCHANGE_NOT_FOUND: " + exchangeId);
    }

    if (actor.institutionId !== record.recipientInstitutionId && !actor.roles?.includes("REGISTRAR_REVIEWER")) {
      throw new Error("RECIPIENT_AUTHORITY_REQUIRED: Only recipient institution staff can advance recipient lifecycle states");
    }

    if (record.exceptionId) {
      const exc = this.exceptions.get(tenantId + ":" + record.exceptionId);
      if (exc && exc.status === "OPEN") {
        throw new Error("OPEN_EXCEPTION_BLOCKS_TRANSITION: Resolve " + record.exceptionId + " before advancing lifecycle");
      }
    }

    const allowedNext = LEGAL_TRANSITIONS[record.state] || [];
    if (!allowedNext.includes(nextState)) {
      throw new Error("ILLEGAL_TRANSITION: Cannot transition from " + record.state + " to " + nextState);
    }

    record.state = nextState;
    record.updatedAt = this.clock();
    record.history.push({
      state: nextState,
      at: record.updatedAt,
      actorId: actor.actorId,
      note: note || ("Transitioned to " + nextState),
    });

    this._recordAudit({
      tenantId,
      actorId: actor.actorId,
      action: "LIFECYCLE_TRANSITIONED",
      targetId: exchangeId,
      evidenceRef,
      outcome: nextState,
      details: { note },
    });

    return structuredClone(record);
  }

  resolveException({ actor, tenantId, exceptionId, resolutionAction, targetLifecycleState, evidenceRef, note }) {
    this._assertActorTenant(actor, tenantId);
    if (!evidenceRef) {
      throw new Error("EVIDENCE_REQUIRED: Exception resolution requires evidenceRef");
    }
    const exc = this.exceptions.get(tenantId + ":" + exceptionId);
    if (!exc) {
      throw new Error("EXCEPTION_NOT_FOUND: " + exceptionId);
    }
    if (exc.status !== "OPEN") {
      throw new Error("EXCEPTION_ALREADY_CLOSED: " + exceptionId);
    }
    const record = this.exchanges.get(tenantId + ":" + exc.exchangeId);
    if (actor.institutionId !== record.recipientInstitutionId && !actor.roles?.includes("REGISTRAR_REVIEWER")) {
      throw new Error("RECIPIENT_AUTHORITY_REQUIRED: Only recipient institution reviewer can resolve exception");
    }

    exc.status = "RESOLVED";
    exc.resolvedAt = this.clock();
    exc.resolvedBy = actor.actorId;
    exc.resolutionAction = resolutionAction;
    exc.resolutionEvidenceRef = evidenceRef;

    this._recordAudit({
      tenantId,
      actorId: actor.actorId,
      action: "EXCEPTION_RESOLVED",
      targetId: exceptionId,
      evidenceRef,
      outcome: resolutionAction,
      details: { exchangeId: exc.exchangeId, targetLifecycleState, note },
    });

    if (targetLifecycleState) {
      return this.advanceLifecycle({
        actor,
        tenantId,
        exchangeId: exc.exchangeId,
        nextState: targetLifecycleState,
        evidenceRef,
        note: note || ("Resolved " + exceptionId + " (" + resolutionAction + ")"),
      });
    }

    return structuredClone(exc);
  }

  // Console snapshot visibility:
  // - Tenant-wide governance roles (GOVERNANCE_VERIFIER, INSTITUTION_ONBOARDER) see the tenant.
  // - Institution-scoped roles (ISSUER_OPERATOR, REGISTRAR_REVIEWER) see only their own
  //   institution, its trust counterparties, exchanges they are party to, the exceptions on
  //   those exchanges, and audit entries about those records.
  // - Any other role, including PLATFORM_ADMIN on its own, is denied.
  getConsoleSnapshot({ actor, tenantId }) {
    this._assertActorTenant(actor, tenantId);
    const roles = Array.isArray(actor.roles) ? actor.roles : [];
    const tenantWide = roles.includes("GOVERNANCE_VERIFIER") || roles.includes("INSTITUTION_ONBOARDER");
    const institutionScoped = roles.includes("ISSUER_OPERATOR") || roles.includes("REGISTRAR_REVIEWER");
    if (!tenantWide && !institutionScoped) {
      throw new Error("AUTHORIZATION_DENIED: Role not permitted to view the institutional console snapshot");
    }
    if (!tenantWide && (typeof actor.institutionId !== "string" || !actor.institutionId.trim())) {
      throw new Error("AUTHORIZATION_DENIED: Institution-scoped role requires a resolved institution");
    }

    let trusts = [...this.trustRelationships.values()].filter((t) => t.tenantId === tenantId);
    let exchanges = [...this.exchanges.values()].filter((e) => e.tenantId === tenantId);
    let exceptions = [...this.exceptions.values()].filter((x) => x.tenantId === tenantId);
    let institutions = [...this.institutions.values()].filter((i) => i.tenantId === tenantId);
    let audit = this.auditLedger.filter((a) => a.tenantId === tenantId);

    if (!tenantWide) {
      const own = actor.institutionId;
      trusts = trusts.filter((t) => t.issuerInstitutionId === own || t.recipientInstitutionId === own);
      const visibleInstitutionIds = new Set([own]);
      for (const t of trusts) {
        visibleInstitutionIds.add(t.issuerInstitutionId);
        visibleInstitutionIds.add(t.recipientInstitutionId);
      }
      institutions = institutions.filter((i) => visibleInstitutionIds.has(i.institutionId));
      exchanges = exchanges.filter((e) => e.issuerInstitutionId === own || e.recipientInstitutionId === own);
      const exchangeIds = new Set(exchanges.map((e) => e.exchangeId));
      exceptions = exceptions.filter((x) => exchangeIds.has(x.exchangeId));
      const visibleTargets = new Set([own, ...trusts.map((t) => t.trustId), ...exchangeIds, ...exceptions.map((x) => x.exceptionId)]);
      audit = audit.filter((a) => visibleTargets.has(a.targetId));
    }

    const byChannel = {};
    const byState = {};
    for (const ex of exchanges) {
      byChannel[ex.intakeChannel] = (byChannel[ex.intakeChannel] || 0) + 1;
      byState[ex.state] = (byState[ex.state] || 0) + 1;
    }

    const openExceptions = exceptions.filter((x) => x.status === "OPEN");
    const reconciledCount = byState.RECONCILED || 0;

    return Object.freeze({
      tenantId,
      generatedAt: this.clock(),
      metrics: {
        activeInstitutions: institutions.filter((i) => i.status === "ACTIVE").length,
        provisionalInstitutions: institutions.filter((i) => i.status === "PROVISIONAL").length,
        activeTrustLinks: trusts.filter((t) => t.status === "ACTIVE").length,
        totalExchanges: exchanges.length,
        reconciledCount,
        reconciliationRatePct: exchanges.length === 0 ? 0 : Math.round((reconciledCount / exchanges.length) * 100),
        openExceptionsCount: openExceptions.length,
        byChannel,
        byState,
      },
      institutions: structuredClone(institutions),
      trustRelationships: structuredClone(trusts),
      exchanges: structuredClone(exchanges),
      exceptions: structuredClone(exceptions),
      recentAudit: structuredClone(audit.slice(-25).reverse()),
    });
  }
}
