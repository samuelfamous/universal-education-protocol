# OmniEd — Institutional Value Proposition

## The problem to investigate

Educational institutions exchange information with other institutions, students, families, employers, credential evaluators, and other authorized parties. These exchanges can involve manual verification, inconsistent formats, fragmented systems, repeated requests, and difficulty establishing the provenance and current status of information.

These are problem hypotheses, not claims that every institution experiences them. Phase 28 must establish which problem a specific institution actually has, how often it occurs, what it costs, and who owns it.

## What OmniEd proposes

OmniEd is an education information-exchange infrastructure layer intended to help institutions:

- exchange defined educational information through interoperable interfaces;
- establish the identity and authority of participating actors and institutions;
- preserve provenance and distinguish received information from verified or accepted information;
- apply scoped authorization before protected operations;
- retain auditable evidence of submissions and lifecycle decisions;
- integrate alongside existing student information systems rather than requiring their replacement.

## Initial use case

A narrowly scoped institution-to-institution educational-record verification workflow:

1. Institution A authorizes issuance of a defined record or test payload.
2. OmniEd receives the submission under verified institutional and actor context.
3. Institution B, or its authorized representative, requests verification.
4. OmniEd evaluates the requesting party\x27s authority and permitted scope.
5. The response communicates the evidence-backed status available to the workflow.
6. The exchange and relevant decisions are auditable.

The first technical demonstration should use synthetic records. Any use of real records requires institutional authorization and completed legal, privacy, security, and data-governance review.

## What OmniEd is not proposing

- Replacing the institution\x27s SIS, registrar, identity provider, or existing records authority.
- Taking ownership of institutional records or deciding academic outcomes.
- Granting authority merely because a person has an account or can authenticate.
- Treating a submitted event as verified or accepted merely because it is structurally valid.
- Claiming universal interoperability, regulatory certification, or legal compliance without evidence.
- Providing distributed multi-region guarantees beyond the currently supported deployment profile.

## Value hypotheses to test

| Hypothesis | Evidence to collect |
|---|---|
| Verification takes less staff time | Baseline and pilot task duration |
| Fewer manual steps are required | Documented workflow comparison |
| Exchange status is clearer | Staff feedback and exception analysis |
| Integration is practical | Actual SIS/API and identity-provider feasibility |
| Audit evidence improves reviewability | Institution\x27s review of generated evidence |
| The workflow is worth adopting | Sponsor decision and willingness to continue |

## The institutional conversation

Ask the institution to describe its current workflow before presenting OmniEd as the answer. Establish the problem, existing tools, data owner, decision-maker, risks, baseline, and success criteria together. If the problem is not material or the integration is not feasible, record that honestly and do not force a pilot.
