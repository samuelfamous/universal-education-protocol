# Phase 25 Institutional Pilot Charter — First Independent Institutional Deployment

**Status:** ACTIVE — Phase 25 Foundation  
**Deployment Boundary:** Single authoritative SQLite database per deployment instance; strict separation between tenant, institution, authentication, and authorization.  
**Objective:** Validate that an independent institution—outside the OmniEd core engineering team—can onboard, integrate an external SIS workflow, execute governed educational record verification exchanges, operate safely under production controls, and attest to measurable operational value.

## Core Principles
1. **Independent Institutional Participation:** Real onboarding, integration, and acceptance must be evidenced by an independent institution rather than internal test fixtures alone.
2. **Fail-Closed Authority & Isolation:** Cross-tenant and cross-institution access/mutations fail closed; unverified or suspended institutions cannot issue or verify records.
3. **Traceability Without Over-Exposure:** Every consequential onboarding, issuance, verification, and suspension action records immutable audit evidence while returning bounded verification attestations.
