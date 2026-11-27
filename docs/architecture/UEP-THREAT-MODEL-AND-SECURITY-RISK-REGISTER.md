# UEP Threat Model and Security Risk Register

**Document ID:** UEP-SECURITY-RISK-001
**Version:** 0.1.0
**Status:** Proposed for Architecture Review
**Scope:** UEP protocol, OmniEd reference platform and conforming integrations

## 1. Purpose

This document defines a repeatable threat-modeling method and initial security risk register. It complements UEP Authorization and Policy, Identity and Tenancy, Event and Audit, Safeguarding, and Privacy specifications. It does not replace application-specific penetration testing or jurisdictional risk assessment.

## 2. Security objectives

Implementations MUST preserve:
- confidentiality of protected education and personal information;
- integrity of authoritative records, events, policies and evidence;
- availability of essential learning and safeguarding workflows;
- authenticity and attributable identity of actors and devices;
- authorization and institutional accountability;
- privacy, safety and resilience under online and offline operation.

## 3. System and trust boundaries

Threat modeling MUST cover:
1. user devices and browser/mobile clients;
2. institutional networks and local runtime;
3. UEP protocol services and domain services;
4. identity providers, session services and credential stores;
5. event transport, queues, synchronization and conflict handling;
6. data stores, backups, search, analytics and logs;
7. Classroom Safeguarding Terminals and other managed devices;
8. third-party integrations, extensions and content providers;
9. administrators, operators, support personnel and automated agents;
10. external institutions and cross-border transfers.

A network boundary is not an authorization boundary. Internal services MUST authenticate and authorize service-to-service operations.

## 4. Threat actors and failure sources

The threat model MUST consider malicious external attackers, compromised users, abusive insiders, compromised vendors, malicious extensions, stolen devices, credential theft, accidental disclosure, misconfiguration, supply-chain compromise, coercion, service outages and environmental hazards.

Not every failure is malicious. Human error, stale policy, incorrect clocks, duplicated messages, partial network failure and inconsistent replicas MUST be modeled.

## 5. Threat analysis method

Each material threat MUST document:
- asset and security property affected;
- actor or failure source;
- preconditions and attack path;
- impact and affected institutions or people;
- likelihood and severity rationale;
- preventive controls;
- detective controls;
- response and recovery;
- residual risk and accountable owner;
- verification evidence and review date.

Risk scoring MUST use an organization-approved scale. A numeric score MUST NOT conceal catastrophic safeguarding or privacy impact.

## 6. Initial risk register

| ID | Threat | Primary impact | Required control direction | Initial priority |
|---|---|---|---|---|
| SEC-R01 | Cross-tenant identifier substitution | Unauthorized data access | Server-derived tenant context; owner checks; negative isolation tests | Critical |
| SEC-R02 | Cross-institution membership confusion | Improper institutional authority | Explicit institution membership and record-owner authorization | Critical |
| SEC-R03 | Stolen or replayed session | Account compromise | Secure sessions, rotation, revocation, step-up and anomaly detection | High |
| SEC-R04 | Privilege escalation through role assignment | Unauthorized actions | Separation of duties, approval, policy evaluation and audit | Critical |
| SEC-R05 | Malicious or compromised extension | Data exfiltration or mutation | Sandboxing, scoped grants, review, signing, revocation and monitoring | Critical |
| SEC-R06 | Offline replay or forged event | Corrupt authoritative records | Device identity, event signatures, idempotency, provenance and server validation | Critical |
| SEC-R07 | Same event ID with altered payload | Integrity compromise | Quarantine and integrity incident; never silently overwrite | Critical |
| SEC-R08 | Safeguarding alert suppression | Physical or emotional harm | Persistent alerts, escalation, independent audit and tested terminal behavior | Critical |
| SEC-R09 | Compromised Classroom Safeguarding Terminal | Missed or false room signal | Dedicated enrollment, room binding, tamper evidence, health monitoring and fallback | Critical |
| SEC-R10 | Excessive support/admin access | Privacy breach | Just-in-time scoped access, reason, audit and review | High |
| SEC-R11 | Sensitive data in telemetry | Secondary disclosure | Redaction, classification, access control and retention limits | High |
| SEC-R12 | Supply-chain dependency compromise | Code execution or data theft | Dependency inventory, provenance, scanning, pinning and response process | High |
| SEC-R13 | Backup or export exposure | Bulk disclosure | Encryption, access control, expiry, restore testing and export audit | High |
| SEC-R14 | AI prompt injection or unsafe tool action | Unauthorized disclosure/action | Treat external content as untrusted; tool allowlists; authorization at action boundary | High |
| SEC-R15 | Denial of service against essential workflows | Learning/safeguarding interruption | Rate limits, capacity controls, graceful degradation and continuity plans | High |
| SEC-R16 | Clock manipulation or timestamp confusion | Incorrect chronology | Distinguish occurred, recorded and received times; trusted time and anomaly review | High |
| SEC-R17 | Insecure device enrollment | Impersonation or false trust | Attested/managed enrollment where available; unique credentials; revocation | High |
| SEC-R18 | Cross-border transfer without authority | Regulatory and privacy exposure | Transfer assessment, destination controls and auditable approval | High |

Priorities are initial architecture judgments, not measured likelihood estimates. Owners and residual scores MUST be assigned before production approval.

## 7. Mandatory control themes

### 7.1 Identity and authorization
Authentication MUST be separate from authorization. Every sensitive action MUST be authorized at the server or trusted policy enforcement point using current context. Client-supplied tenant, institution, role or ownership values MUST NOT establish authority.

### 7.2 Tenant and institution isolation
Isolation MUST be tested at API, query, event, cache, search, export, backup and support-tool layers. Negative tests MUST attempt cross-tenant and cross-institution access.

### 7.3 Event integrity
Event identity, idempotency, provenance, authorization and conflict handling MUST follow UEP Event and Audit. A valid signature proves possession of a key, not the human identity or authority of the signer.

### 7.4 Device trust
Device identity MUST be distinct from device health, room assignment and actor authorization. Device compromise and revocation MUST be modeled.

### 7.5 Human safety
Safeguarding controls MUST remain operational under failure and must not be bypassed by generic administrative permissions. The Classroom Safeguarding Terminal requirement is defined by UEP Safeguarding and remains mandatory.

### 7.6 AI and automation
AI output is untrusted input until validated. Models MUST NOT create authority, bypass policy or independently finalize decisions reserved for accountable humans or institutions.

## 8. Secure development and supply chain

Production components MUST have an owner, supported version, dependency inventory, vulnerability response process and release provenance. Secrets MUST NOT be committed to source control. Build and deployment credentials MUST be scoped and separated.

Security review MUST occur for new trust boundaries, sensitive data flows, authorization changes, cryptographic changes, new extensions and new device classes.

## 9. Incident response

An incident process MUST define detection, triage, containment, evidence preservation, notification assessment, recovery, lessons learned and closure. Incidents involving children, safeguarding, restricted data or cross-tenant exposure require specialized escalation.

Incident evidence MUST preserve chronology and chain of custody. Containment MUST avoid destroying evidence or silently mutating authoritative records.

## 10. Verification scenarios

- Tenant A cannot retrieve Tenant B data through altered identifiers, filters, exports or caches.
- A staff member cannot grant themselves a privileged role.
- A revoked device cannot submit accepted authoritative events.
- A malicious extension cannot access data outside its approved grant.
- A conflicting event ID and changed payload is quarantined.
- Support personnel cannot browse restricted learner records without scoped approval.
- AI-generated instructions cannot authorize a tool action.
- Safeguarding terminal outage activates the governed fallback and escalation path.

## 11. Acceptance criteria

1. Threat models exist for every production trust boundary.
2. Critical risks have accountable owners and tested mitigations.
3. Tenant and institution isolation tests cover all data surfaces.
4. Security incidents preserve evidence and audit chronology.
5. Device and extension revocation are testable.
6. Dependency and release provenance are maintained.
7. Security controls are tested under offline and degraded conditions.
8. Residual risk is explicitly accepted by authorized governance.

## 12. Governance and deferred decisions

Risk acceptance authority, scoring thresholds, penetration-test frequency, vulnerability SLAs, bug bounty scope and incident notification timelines MUST be set by the accountable operator and applicable law.

## 13. Final rule

Security is an end-to-end property of identity, authorization, data, devices, events, people, suppliers and operations. No single perimeter or technology can substitute for that system of controls.
