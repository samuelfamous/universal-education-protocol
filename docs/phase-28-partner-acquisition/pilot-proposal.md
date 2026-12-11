# OmniEd Controlled Institutional Pilot — Proposal Template

**Document status:** DRAFT — NOT AN AGREEMENT  
**Institution:** [Institution name]  
**Proposed sponsor:** [Name / role]  
**Technical contact:** [Name / role]  
**Version / date:** [Version / date]

## 1. Purpose

Evaluate whether OmniEd can support a specific, institution-approved educational information exchange alongside the institution\x27s existing systems.

## 2. Proposed scope

The parties will select one bounded workflow, such as issuance of a defined educational-record test payload and verification by an authorized recipient.

The pilot will specify:
- participating organizations and their roles;
- exact record type and permitted fields;
- identity and authorization model;
- SIS integration method and test environment;
- expected request and response behavior;
- audit evidence to be reviewed;
- start, end, and review dates.

## 3. Out of scope

Unless separately reviewed and approved in writing:
- replacement of the institution\x27s SIS or authoritative records system;
- production-scale or nationwide deployment;
- unrestricted access to student records;
- academic decisions or changes to institutional records;
- custody of institutional records on behalf of the institution;
- claims of legal or regulatory certification;
- multi-node or multi-region consistency guarantees;
- integrations not expressly listed in the agreed scope.

## 4. Data and environment

The initial technical evaluation should use synthetic data. If real or identifiable information is later proposed, the parties must first document the lawful basis and purpose, data ownership/control, permitted fields, access, retention, deletion, security measures, incident responsibilities, and required agreements and approvals.

No real student data may be loaded merely because a technical connection exists.

## 5. Responsibilities

### Institution
- appoint an authorized sponsor and technical contact;
- identify the data owner and relevant reviewers;
- approve the workflow, test data, and permitted use;
- provide documented interface information and test access where authorized;
- review results and report operational concerns.

### OmniEd team
- provide the agreed pilot software and technical documentation;
- configure only the agreed environment and integrations;
- enforce authentication, authorization, tenant and institutional scope;
- provide audit and operational evidence within the agreed scope;
- document incidents, limitations, and unresolved risks;
- support agreed testing and exit activities.

### Shared
- approve acceptance criteria before execution;
- agree incident communication and escalation;
- review results and decide whether to stop, revise, or continue.

## 6. Security and governance gates

Before any real-data processing or production use:
- complete institutional security review;
- complete privacy and legal review appropriate to the institution and jurisdiction;
- execute required agreements, including a data-processing agreement where applicable;
- approve identity-provider and SIS integration configuration;
- approve data retention, deletion, backup, and access controls;
- document incident response and notification responsibilities;
- approve operational support and rollback arrangements.

No compliance claim is made by this proposal.

## 7. Measurement

Agree baseline and measurement method before the pilot. Potential measures:
- elapsed verification time;
- staff minutes per case;
- manual steps per case;
- successful and unsuccessful exchange rates;
- exception and retry frequency;
- integration effort and support workload;
- staff assessment of traceability and usefulness.

Targets must be jointly agreed and must not be invented after results are known.

## 8. Acceptance and exit

The pilot ends with a documented review against agreed criteria. Either party may pause or terminate under the eventual written agreement. Exit must cover access revocation, credential/key handling, data return or deletion, retention exceptions, audit evidence, and confirmation of completed actions.

## 9. Commercial terms

Pricing, hosting costs, support commitments, service levels, liability, insurance, and procurement terms are intentionally unresolved. They must be negotiated and approved before a binding engagement.

## 10. Approval

This proposal is not binding and does not authorize data access, deployment, or processing. Any pilot requires a separately executed agreement and the institution\x27s required approvals.

Institution representative: ____________________  Date: __________

OmniEd representative: ________________________  Date: __________
