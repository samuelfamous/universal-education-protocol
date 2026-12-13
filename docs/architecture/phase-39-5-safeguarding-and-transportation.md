# Phase 39.5 — Safeguarding and Transportation

## Overview
Phase 39.5 extends `src/domain/slices/safeguarding-and-transportation-slice.mjs` to treat child protection and transportation safety as first-class governed capabilities anchored in UEP authority, device trust boundaries, offline uncertainty states, and append-only audit trails.

## Core Capabilities Implemented
1. **Guardian Authority, Approved Collectors & Custody Restrictions**: Distinguishes custodial guardians from delegated/approved collectors, records custody restrictions, enforces online UEP verification for grants, and blocks AI/automated actors (`AI_SAFEGUARDING_DECISION_FORBIDDEN`).
2. **Secure Pickup & Handover**: Enforces active custody/collector authorization, absence of active welfare holds, explicit staff acknowledgment, and single-use pickup passes that cannot be replayed (`PICKUP_PASS_ALREADY_CONSUMED`). **A token, pass, QR code, device, or scan never independently authorizes releasing a child.**
3. **Transportation Operations**: Supports route manifests (`createTransportManifest`), route events (`recordTransportRouteEvent`), boarding/disembarking handovers bound to active manifests, and guardian notification records (`listGuardianNotifications`).
4. **Classroom & Activity-Room Protection (CST)**: Supports room-bound terminal enrollment (`enrollSafeguardingTerminal`), safeguarding alerts (`raiseSafeguardingAlert`), and staff acknowledgment (`acknowledgeSafeguardingAlert`) while explicitly distinguishing acknowledgment from resolution/handover completion.
5. **Offline Safeguarding**: Preserves explicit uncertainty states (`PENDING_INSTITUTIONAL_VERIFICATION`) when operating offline, captures offline commands via `offlineBridge`, and blocks prohibited PII fields.
