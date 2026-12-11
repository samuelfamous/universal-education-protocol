# Phase 28 Acceptance Criteria & Launch Decision Gate (Workstream 28.7)

Phase 28 is complete **only** when all seven acceptance criteria are backed by verifiable, non-self-approved institutional evidence:

1. **Partner Identified & Qualified:** At least one external educational institution is independently identified and passes the Partner Qualification Framework.
2. **Representative Agreement:** An authorized institutional representative formally agrees to explore participation.
3. **Operational Problem Documented:** A genuine records-verification or exchange workload (with baseline metrics) is documented.
4. **Contacts Identified:** Both a technical contact and an authorized institutional data owner are named.
5. **Responsibilities & Boundaries Agreed:** The Pilot Agreement & Boundary Checklist is accepted by both parties.
6. **Integration Feasibility Established:** OIDC identity provider and SIS connectivity requirements are verified against `npm run pilot:25:intake`.
7. **Controlled Pilot Authorized:** The institution formally authorizes pilot commencement (`LAUNCH_APPROVED`).

## Launch Decision Rule
- **`LAUNCH_APPROVED`:** All 7 criteria satisfied with verified external institutional authorization.
- **`PENDING_PARTNER_ENGAGEMENT`:** Acquisition package ready; external institutional qualification or authorization still in progress.
- **`LAUNCH_BLOCKED`:** Unqualified partner, missing data-owner/technical contacts, unverified boundaries, or self-approval attempt.
