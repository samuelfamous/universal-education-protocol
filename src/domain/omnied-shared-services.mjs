import { randomUUID, createHash } from "node:crypto";

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || ArrayBuffer.isView(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item);
    }
    return Object.freeze(value);
  }
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}

export const SHARED_SERVICE_NAMES = Object.freeze([
  "identity",
  "authorization",
  "notifications",
  "search",
  "files",
  "audit"
]);

// Namespaces whose records are restricted to named people, not to everyone in
// the institution. Safeguarding is restricted by DOMAIN-OWN-01 and the
// safeguarding requirements of Stage 7.7 and 10.4.
export const RESTRICTED_SEARCH_NAMESPACES = Object.freeze([
  "safeguarding.custody",
  "safeguarding.transportation",
  "safeguarding.incidents",
  "safeguarding.audit",
]);

export function createOmniEdSharedServices({
  registry,
  dataBoundary,
  authorizeUepAction,
  resolveVerifiedActor = null,
  deliverNotification = null,
  // Optional server-side recipient resolver: ({ recipient_ref, tenant_id, institution_id })
  // -> { verified, tenant_id, institution_id }. Without it recipients are labelled UNVERIFIED.
  resolveRecipient = null,
  executeScopedSearch = null,
  // Per-record check for restricted namespaces: ({ actor_context, namespace, hit })
  // -> true only if this caller may see this record. Without it, restricted
  // namespaces are not searchable at all.
  authorizeSearchHit = null,
  // Further namespaces an institution treats as restricted. These add to
  // RESTRICTED_SEARCH_NAMESPACES and can never remove any.
  restrictedSearchNamespaces = [],
  storeFileObject = null,
  readFileObject = null,
  // Obligation verifier: ({ obligations, decision, domain_id, action, resource_ref, actor })
  // -> { satisfied: true, verified: true } only when every obligation attached to a
  // PERMIT has been met. A PERMIT that carries obligations is refused without it.
  verifyObligations = null,
  nowFn = () => new Date().toISOString(),
  // Production must verify identity server-side. Without a resolver, caller
  // claims are accepted only outside production and are labelled CALLER_ASSERTED.
  requireVerifiedIdentity = process.env.NODE_ENV === "production",
  // Stage 2: every protected operation needs a verifiable authority path. A
  // PERMIT that carries no decision evidence cannot be verified, so production
  // refuses it. Outside production it is allowed and labelled NOT_PROVIDED.
  requireDecisionEvidence = process.env.NODE_ENV === "production"
}) {
  if (!registry || typeof registry.getDomain !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (!dataBoundary || typeof dataBoundary.guardRead !== "function" || typeof dataBoundary.guardWrite !== "function") {
    throw new TypeError("A valid domain dataBoundary is required.");
  }
  if (!Array.isArray(restrictedSearchNamespaces) || restrictedSearchNamespaces.some((n) => typeof n !== "string" || n.trim() === "")) {
    throw new TypeError("restrictedSearchNamespaces must be a list of namespaces.");
  }
  const restrictedNamespaces = new Set([...RESTRICTED_SEARCH_NAMESPACES, ...restrictedSearchNamespaces.map((n) => n.trim())]);
  if (typeof authorizeUepAction !== "function") {
    throw new TypeError("authorizeUepAction function is required.");
  }
  if (requireVerifiedIdentity === true && typeof resolveVerifiedActor !== "function") {
    throw new TypeError(
      "IDENTITY_VERIFIER_REQUIRED: resolveVerifiedActor is required when verified identity is mandatory (production)."
    );
  }

  const auditEntries = [];
  const notificationOutbox = [];
  const fileRegistry = new Map();

  function recordAuditEntry({
    domain_id,
    service_name,
    action,
    tenant_id,
    institution_id = null,
    actor_ref,
    resource_ref = null,
    outcome,
    evidence_ref = null,
    metadata = {}
  }) {
    const cleanDomain = requireNonEmptyString(domain_id, "domain_id");
    const cleanService = requireNonEmptyString(service_name, "service_name");
    const cleanAction = requireNonEmptyString(action, "action");
    const cleanTenant = requireNonEmptyString(tenant_id, "tenant_id");
    const cleanActor = requireNonEmptyString(actor_ref, "actor_ref");
    const cleanOutcome = requireNonEmptyString(outcome, "outcome");

    const entry = deepFreeze({
      audit_id: `aud-${randomUUID()}`,
      domain_id: cleanDomain,
      service_name: cleanService,
      action: cleanAction,
      tenant_id: cleanTenant,
      institution_id: institution_id ? requireNonEmptyString(institution_id, "institution_id") : null,
      actor_ref: cleanActor,
      resource_ref,
      outcome: cleanOutcome,
      evidence_ref,
      metadata: metadata && typeof metadata === "object" ? metadata : {},
      recorded_at: nowFn()
    });
    auditEntries.push(entry);
    return entry;
  }

  function listAuditEntries({ tenant_id = null, domain_id = null } = {}) {
    // Audit review is always tenant-scoped; there is no cross-tenant listing.
    requireNonEmptyString(tenant_id, "tenant_id");
    return Object.freeze(
      auditEntries.filter((e) => {
        if (tenant_id && e.tenant_id !== tenant_id) return false;
        if (domain_id && e.domain_id !== domain_id) return false;
        return true;
      })
    );
  }

  async function resolveIdentity({ requesting_domain_id, actor_context }) {
    const domainId = requireNonEmptyString(requesting_domain_id, "requesting_domain_id");
    if (!registry.getDomain(domainId)) {
      throw new Error(`UNKNOWN_DOMAIN: Domain "${domainId}" is not registered.`);
    }
    if (!actor_context || typeof actor_context !== "object" || Array.isArray(actor_context)) {
      throw new Error("UNVERIFIED_ACTOR_CONTEXT: actor_context is required.");
    }
    const actorRef = requireNonEmptyString(actor_context.actor_ref, "actor_context.actor_ref");
    const tenantId = requireNonEmptyString(actor_context.tenant_id, "actor_context.tenant_id");
    const institutionId = actor_context.institution_id
      ? requireNonEmptyString(actor_context.institution_id, "actor_context.institution_id")
      : null;

    const verifierConfigured = typeof resolveVerifiedActor === "function";
    let resolved;
    if (verifierConfigured) {
      try {
        resolved = await resolveVerifiedActor({ actor_ref: actorRef, tenant_id: tenantId, institution_id: institutionId });
      } catch {
        resolved = null;
      }
      // A verified identity must match every claim exactly; the server never
      // silently substitutes a different actor, tenant or institution.
      if (
        resolved &&
        resolved.verified === true &&
        (resolved.actor_ref !== actorRef ||
          resolved.tenant_id !== tenantId ||
          (institutionId !== null && resolved.institution_id !== institutionId))
      ) {
        resolved = { verified: false, reason: "identity_claim_mismatch" };
      }
    } else {
      resolved = {
        verified: true,
        actor_ref: actorRef,
        tenant_id: tenantId,
        institution_id: institutionId,
        roles: Array.isArray(actor_context.roles) ? actor_context.roles : []
      };
    }

    if (!resolved || resolved.verified !== true) {
      recordAuditEntry({
        domain_id: domainId,
        service_name: "identity",
        action: "resolve_identity",
        tenant_id: tenantId,
        institution_id: institutionId,
        actor_ref: actorRef,
        outcome: "DENIED"
      });
      throw new Error(`IDENTITY_VERIFICATION_FAILED: Unable to verify actor "${actorRef}" in tenant "${tenantId}".`);
    }

    const identityRecord = deepFreeze({
      verified: true,
      actor_ref: resolved.actor_ref,
      tenant_id: resolved.tenant_id,
      institution_id: resolved.institution_id ?? institutionId,
      roles: Object.freeze(Array.isArray(resolved.roles) ? resolved.roles.slice() : []),
      identity_assurance: verifierConfigured ? "VERIFIED" : "CALLER_ASSERTED"
    });

    recordAuditEntry({
      domain_id: domainId,
      service_name: "identity",
      action: "resolve_identity",
      tenant_id: tenantId,
      institution_id: identityRecord.institution_id,
      actor_ref: actorRef,
      outcome: "VERIFIED",
      metadata: { identity_assurance: identityRecord.identity_assurance }
    });

    return identityRecord;
  }

  async function authorizeOperation({
    requesting_domain_id,
    action,
    resource_ref = null,
    actor_context,
    execution_mode = "ONLINE"
  }) {
    const domainId = requireNonEmptyString(requesting_domain_id, "requesting_domain_id");
    const domain = registry.getDomain(domainId);
    if (!domain) {
      throw new Error(`UNKNOWN_DOMAIN: Domain "${domainId}" is not registered.`);
    }
    const cleanAction = requireNonEmptyString(action, "action");
    const identity = await resolveIdentity({ requesting_domain_id: domainId, actor_context });

    const decision = await authorizeUepAction({
      domain_id: domainId,
      policy_scope: domain.authority.policy_scope,
      action: cleanAction,
      resource_ref,
      execution_mode,
      actor_context: identity
    });

    let permitted = Boolean(decision && decision.permitted === true);
    let denialReason = decision?.reason ?? "DENY";
    const obligations = decision?.obligations;
    const hasObligations =
      obligations !== undefined && obligations !== null &&
      !(Array.isArray(obligations) && obligations.length === 0);
    let obligationStatus = hasObligations ? "UNVERIFIED" : "NONE";
    if (permitted && hasObligations) {
      if (!Array.isArray(obligations)) {
        permitted = false;
        denialReason = "OBLIGATIONS_MALFORMED";
      } else if (typeof verifyObligations !== "function") {
        permitted = false;
        denialReason = "OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFIER_UNAVAILABLE";
      } else {
        let result;
        try {
          result = await verifyObligations({
            obligations: deepFreeze(structuredClone(obligations)),
            decision: deepFreeze(structuredClone(decision)),
            domain_id: domainId,
            action: cleanAction,
            resource_ref,
            actor: identity
          });
        } catch {
          result = null;
        }
        if (!result || result.satisfied !== true || result.verified !== true) {
          permitted = false;
          denialReason = "OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFICATION_FAILED";
        } else {
          obligationStatus = "SATISFIED";
        }
      }
    }
    const evidenceRef =
      typeof decision?.evidence_ref === "string" && decision.evidence_ref.trim() !== ""
        ? decision.evidence_ref
        : null;
    if (permitted && evidenceRef === null && requireDecisionEvidence) {
      permitted = false;
      denialReason = "DECISION_EVIDENCE_MISSING";
    }
    recordAuditEntry({
      domain_id: domainId,
      service_name: "authorization",
      action: cleanAction,
      tenant_id: identity.tenant_id,
      institution_id: identity.institution_id,
      actor_ref: identity.actor_ref,
      resource_ref,
      outcome: permitted ? "PERMIT" : "DENY",
      evidence_ref: evidenceRef,
      metadata: { obligation_status: obligationStatus, decision_evidence: evidenceRef ? "PROVIDED" : "NOT_PROVIDED" }
    });

    if (!permitted) {
      throw new Error(
        `UEP_AUTHORIZATION_DENIED: Shared authorization denied "${domainId}.${cleanAction}" (${denialReason}).`
      );
    }

    return deepFreeze({
      permitted: true,
      decision: "PERMIT",
      domain_id: domainId,
      policy_scope: domain.authority.policy_scope,
      // No evidence is invented: when the decision carried none, this is null.
      evidence_ref: evidenceRef,
      decision_evidence: evidenceRef ? "PROVIDED" : "NOT_PROVIDED",
      obligation_status: obligationStatus,
      actor: identity
    });
  }

  async function sendNotification({
    requesting_domain_id,
    actor_context,
    recipient_ref,
    channel = "IN_APP",
    template_code,
    payload = {}
  }) {
    const cleanRecipient = requireNonEmptyString(recipient_ref, "recipient_ref");
    const auth = await authorizeOperation({
      requesting_domain_id,
      action: `notify:${requireNonEmptyString(template_code, "template_code")}`,
      resource_ref: cleanRecipient,
      actor_context
    });

    // Recipient resolution: a recipient outside the sender's tenant or institution
    // is refused. Without a resolver the recipient is explicitly UNVERIFIED.
    let recipientScope = "UNVERIFIED";
    if (typeof resolveRecipient === "function") {
      let resolved = null;
      try {
        resolved = await resolveRecipient({
          recipient_ref: cleanRecipient,
          tenant_id: auth.actor.tenant_id,
          institution_id: auth.actor.institution_id
        });
      } catch {
        resolved = null;
      }
      const inScope =
        resolved &&
        resolved.verified === true &&
        resolved.tenant_id === auth.actor.tenant_id &&
        (auth.actor.institution_id === null || auth.actor.institution_id === undefined ||
          resolved.institution_id === auth.actor.institution_id);
      if (!inScope) {
        recordAuditEntry({
          domain_id: requesting_domain_id,
          service_name: "notifications",
          action: "send_notification",
          tenant_id: auth.actor.tenant_id,
          institution_id: auth.actor.institution_id,
          actor_ref: auth.actor.actor_ref,
          resource_ref: cleanRecipient,
          outcome: "RECIPIENT_REFUSED",
          evidence_ref: auth.evidence_ref
        });
        throw new Error(`RECIPIENT_OUT_OF_SCOPE: Recipient "${cleanRecipient}" is not a verified recipient in the sender's tenant and institution.`);
      }
      recipientScope = "VERIFIED";
    }

    const notificationId = `ntf-${randomUUID()}`;
    const queuedAt = nowFn();

    // Delivery status is reported as it actually is: QUEUED when no channel adapter
    // is configured, DELIVERED_TO_CHANNEL when the adapter accepted it, and
    // DELIVERY_FAILED when it did not. Failures are recorded, never retried blindly.
    let deliveryStatus = "QUEUED";
    let deliveryError = null;
    if (typeof deliverNotification === "function") {
      const draft = deepFreeze({
        notification_id: notificationId,
        domain_id: requesting_domain_id,
        tenant_id: auth.actor.tenant_id,
        institution_id: auth.actor.institution_id,
        recipient_ref: cleanRecipient,
        recipient_scope: recipientScope,
        channel: requireNonEmptyString(channel, "channel"),
        template_code: template_code.trim(),
        payload,
        authorization_evidence_ref: auth.evidence_ref,
        queued_at: queuedAt
      });
      try {
        await deliverNotification(draft);
        deliveryStatus = "DELIVERED_TO_CHANNEL";
      } catch (err) {
        deliveryStatus = "DELIVERY_FAILED";
        deliveryError = err instanceof Error ? err.message : "delivery_failed";
      }
    }

    const message = deepFreeze({
      notification_id: notificationId,
      domain_id: requesting_domain_id,
      tenant_id: auth.actor.tenant_id,
      institution_id: auth.actor.institution_id,
      recipient_ref: cleanRecipient,
      recipient_scope: recipientScope,
      channel: requireNonEmptyString(channel, "channel"),
      template_code: template_code.trim(),
      payload,
      authorization_evidence_ref: auth.evidence_ref,
      queued_at: queuedAt,
      delivery_status: deliveryStatus,
      delivery_error: deliveryError,
      automatic_retry: false
    });
    notificationOutbox.push(message);

    recordAuditEntry({
      domain_id: requesting_domain_id,
      service_name: "notifications",
      action: "send_notification",
      tenant_id: auth.actor.tenant_id,
      institution_id: auth.actor.institution_id,
      actor_ref: auth.actor.actor_ref,
      resource_ref: message.notification_id,
      outcome: deliveryStatus,
      evidence_ref: auth.evidence_ref,
      metadata: { recipient_scope: recipientScope }
    });

    return message;
  }

  async function querySearch({
    requesting_domain_id,
    namespace,
    actor_context,
    query_text,
    filters = {},
    // Required for restricted namespaces: why this person is searching.
    purpose = null
  }) {
    const cleanQuery = requireNonEmptyString(query_text, "query_text");
    const identity = await resolveIdentity({ requesting_domain_id, actor_context });
    const scope = {
      tenant_id: identity.tenant_id,
      ...(identity.institution_id ? { institution_id: identity.institution_id } : {})
    };

    const readGrant = await dataBoundary.guardRead({
      requesting_domain_id,
      namespace,
      scope,
      actor_context: identity
    });

    const restricted = restrictedNamespaces.has(readGrant.namespace);
    if (restricted && typeof authorizeSearchHit !== "function") {
      throw new Error(`SEARCH_RESTRICTED_NAMESPACE: ${readGrant.namespace} holds restricted records and needs a per-record search check.`);
    }
    if (restricted && (typeof purpose !== "string" || purpose.trim() === "")) {
      throw new Error(`SEARCH_PURPOSE_REQUIRED: searching ${readGrant.namespace} needs a stated purpose.`);
    }

    const rawHits = typeof executeScopedSearch === "function"
      ? await executeScopedSearch({
          domain_id: requesting_domain_id,
          owner_domain_id: readGrant.owner_domain_id,
          namespace: readGrant.namespace,
          scope,
          query_text: cleanQuery,
          filters
        })
      : [];

    // No search result may reveal content outside the caller's scope. A hit must
    // carry the caller's tenant, and an institution-scoped hit must carry the
    // caller's institution. Unverifiable hits are suppressed, and the suppressed
    // count is recorded in the audit trail only, never returned to the caller.
    const candidates = Array.isArray(rawHits) ? rawHits : [];
    const inScope = candidates.filter((hit) => {
      if (!hit || typeof hit !== "object") return false;
      if (hit.tenant_id !== identity.tenant_id) return false;
      // A hit labelled with another namespace came from the wrong index.
      if (hit.namespace !== undefined && hit.namespace !== readGrant.namespace) return false;
      if (hit.institution_id !== undefined && hit.institution_id !== null) {
        return identity.institution_id !== null && hit.institution_id === identity.institution_id;
      }
      // A restricted record must name its institution to be shown at all.
      return !restricted;
    });
    // In a restricted namespace, being in the same institution is not enough:
    // each record is checked for this caller, and any doubt suppresses it.
    const hits = [];
    for (const hit of inScope) {
      if (!restricted) { hits.push(hit); continue; }
      let allowed = false;
      try {
        allowed = (await authorizeSearchHit({ actor_context: identity, namespace: readGrant.namespace, hit })) === true;
      } catch {
        allowed = false;
      }
      if (allowed) hits.push(hit);
    }
    const suppressed = candidates.length - hits.length;

    recordAuditEntry({
      domain_id: requesting_domain_id,
      service_name: "search",
      action: "query_search",
      tenant_id: identity.tenant_id,
      institution_id: identity.institution_id,
      actor_ref: identity.actor_ref,
      resource_ref: readGrant.namespace,
      outcome: suppressed > 0 ? "EXECUTED_WITH_SUPPRESSION" : "EXECUTED",
      // A sensitive search records its purpose and which records it showed
      // (identifiers only, never content), so it can be reviewed later.
      metadata: restricted
        ? { hit_count: hits.length, suppressed_out_of_scope_hits: suppressed, sensitive: true, purpose: purpose.trim(), revealed_record_ids: hits.map((h) => (typeof h.id === "string" ? h.id : null)) }
        : { hit_count: hits.length, suppressed_out_of_scope_hits: suppressed }
    });

    return deepFreeze({
      namespace: readGrant.namespace,
      owner_domain_id: readGrant.owner_domain_id,
      tenant_id: identity.tenant_id,
      hits
    });
  }

  async function registerFile({
    requesting_domain_id,
    namespace,
    actor_context,
    file_name,
    mime_type,
    content_bytes
  }) {
    const cleanName = requireNonEmptyString(file_name, "file_name");
    const cleanMime = requireNonEmptyString(mime_type, "mime_type");
    if (!content_bytes || (typeof content_bytes !== "string" && !Buffer.isBuffer(content_bytes))) {
      throw new TypeError("content_bytes must be a string or Buffer.");
    }

    const identity = await resolveIdentity({ requesting_domain_id, actor_context });
    const scope = {
      tenant_id: identity.tenant_id,
      ...(identity.institution_id ? { institution_id: identity.institution_id } : {})
    };

    const writeGrant = await dataBoundary.guardWrite({
      requesting_domain_id,
      namespace,
      scope,
      actor_context: identity
    });

    const buf = Buffer.isBuffer(content_bytes) ? content_bytes : Buffer.from(content_bytes, "utf8");
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const fileId = `file-${randomUUID()}`;

    const descriptor = deepFreeze({
      file_id: fileId,
      owner_domain_id: writeGrant.owner_domain_id,
      namespace: writeGrant.namespace,
      tenant_id: identity.tenant_id,
      institution_id: identity.institution_id,
      file_name: cleanName,
      mime_type: cleanMime,
      byte_length: buf.byteLength,
      sha256,
      uploaded_by: identity.actor_ref,
      created_at: nowFn()
    });

    if (typeof storeFileObject === "function") {
      await storeFileObject({ descriptor, content_bytes: buf });
    }
    fileRegistry.set(fileId, { descriptor, content_bytes: buf });

    recordAuditEntry({
      domain_id: requesting_domain_id,
      service_name: "files",
      action: "register_file",
      tenant_id: identity.tenant_id,
      institution_id: identity.institution_id,
      actor_ref: identity.actor_ref,
      resource_ref: fileId,
      outcome: "STORED",
      metadata: { namespace: writeGrant.namespace, sha256 }
    });

    return descriptor;
  }

  async function readFile({
    requesting_domain_id,
    file_id,
    actor_context
  }) {
    const cleanFileId = requireNonEmptyString(file_id, "file_id");
    const stored = fileRegistry.get(cleanFileId);
    if (!stored) {
      throw new Error(`UNKNOWN_FILE: File "${cleanFileId}" does not exist.`);
    }
    const identity = await resolveIdentity({ requesting_domain_id, actor_context });
    if (stored.descriptor.tenant_id !== identity.tenant_id) {
      throw new Error(`TENANT_BOUNDARY_VIOLATION: File "${cleanFileId}" belongs to another tenant.`);
    }

    const scope = {
      tenant_id: identity.tenant_id,
      ...(stored.descriptor.institution_id ? { institution_id: stored.descriptor.institution_id } : {})
    };
    await dataBoundary.guardRead({
      requesting_domain_id,
      namespace: stored.descriptor.namespace,
      scope,
      actor_context: identity
    });

    const content = typeof readFileObject === "function"
      ? await readFileObject({ descriptor: stored.descriptor })
      : stored.content_bytes;

    // Integrity verification: content must match the digest recorded at upload.
    const contentBuf = Buffer.isBuffer(content)
      ? content
      : typeof content === "string"
        ? Buffer.from(content, "utf8")
        : null;
    if (!contentBuf || createHash("sha256").update(contentBuf).digest("hex") !== stored.descriptor.sha256) {
      recordAuditEntry({
        domain_id: requesting_domain_id,
        service_name: "files",
        action: "read_file",
        tenant_id: identity.tenant_id,
        institution_id: identity.institution_id,
        actor_ref: identity.actor_ref,
        resource_ref: cleanFileId,
        outcome: "INTEGRITY_VIOLATION"
      });
      throw new Error(`FILE_INTEGRITY_VIOLATION: File "${cleanFileId}" does not match its recorded digest.`);
    }

    recordAuditEntry({
      domain_id: requesting_domain_id,
      service_name: "files",
      action: "read_file",
      tenant_id: identity.tenant_id,
      institution_id: identity.institution_id,
      actor_ref: identity.actor_ref,
      resource_ref: cleanFileId,
      outcome: "READ"
    });

    return deepFreeze({
      descriptor: stored.descriptor,
      content_bytes: content
    });
  }

  return Object.freeze({
    service_names: SHARED_SERVICE_NAMES,
    identity: Object.freeze({ resolveIdentity }),
    authorization: Object.freeze({ authorizeOperation }),
    notifications: Object.freeze({
      sendNotification,
      listOutbox: ({ tenant_id = null } = {}) =>
        Object.freeze(tenant_id ? notificationOutbox.filter((m) => m.tenant_id === tenant_id) : notificationOutbox.slice())
    }),
    search: Object.freeze({ querySearch }),
    files: Object.freeze({ registerFile, readFile }),
    audit: Object.freeze({ recordAuditEntry, listAuditEntries })
  });
}

