import test from "node:test";
import assert from "node:assert/strict";

import {
  createApplicationComposition
} from "../../src/runtime/application-composition.mjs";

const EVENT_REPOSITORY_METHODS = Object.freeze([
  "appendFencedSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

const POLICY_REPOSITORY_METHODS = Object.freeze([
  "resolvePolicySet",
  "resolvePolicySetByRef",
  "resolvePolicyVersion",
  "listPolicyVersions",
  "listPolicyApprovals",
  "listPolicyReferences",
  "listPublicationEvents"
]);

const PIP_METHODS = Object.freeze([
  "permissions",
  "relationships",
  "restrictions",
  "delegations"
]);

function createDependencies() {
  const identityAuthorityRepository = {
    resolveActorByExternalIdentity() {},
    resolveTenantForActor() {},
    resolveTenantAuthorityRevision() {},
    resolveResource() {},
    resolveInstitutionMembership() {},
    resolvePlatformSystemAuthority() {},
    resolveServicePrincipal() {}
  };

  const eventLedgerRepository = {
    appendFencedSubmission() {},
    getEventIdentity() {},
    getSubmissionsByEventId() {},
    appendDispositionTransition() {},
    getDispositionHistory() {}
  };

  const policyAuthorityRepository = {
    resolvePolicySet() {},
    resolvePolicySetByRef() {},
    resolvePolicyVersion() {},
    listPolicyVersions() {},
    listPolicyApprovals() {},
    listPolicyReferences() {},
    listPublicationEvents() {}
  };

  const policyAuthorityOptions = {
    resolvePolicyKey() {},
    verifyPublicationEvent() {},
    verifyApprovals() {},
    checkPolicyRevocation() {}
  };

  const policyInformationProviders = {
    permissions() {},
    relationships() {},
    restrictions() {},
    delegations() {}
  };

  return {
    oidcOptions: {
      issuer: "https://identity.example.test",
      audience: "uep-api",
      jwksUri: "https://identity.example.test/.well-known/jwks.json"
    },
    identityAuthorityRepository,
    eventLedgerRepository,
    policyAuthorityRepository,
    policyAuthorityOptions,
    policyInformationProviders,
    policyEvaluator() {},
    resolveSubmissionContext() {},
    verifyAuthenticity() {},
    checkRevocation() {},
    verifyDependencySnapshot() {},
    verifyObligations() {}
  };
}

test("composition rejects missing production dependencies", () => {
  assert.throws(
    () => createApplicationComposition(),
    /oidcOptions must be an object/
  );
});

test("composition rejects an incomplete identity repository", () => {
  const dependencies = createDependencies();
  delete dependencies.identityAuthorityRepository.resolveResource;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /identityAuthorityRepository\.resolveResource must be a function/
  );
});

test("composition requires tenant authority revision resolution", () => {
  const dependencies = createDependencies();
  delete dependencies.identityAuthorityRepository.resolveTenantAuthorityRevision;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /identityAuthorityRepository\.resolveTenantAuthorityRevision must be a function/
  );
});

test("composition rejects each missing durable event ledger repository method", async (t) => {
  for (const method of EVENT_REPOSITORY_METHODS) {
    await t.test(`requires ${method}()`, () => {
      const dependencies = createDependencies();
      delete dependencies.eventLedgerRepository[method];

      assert.throws(
        () => createApplicationComposition(dependencies),
        new RegExp(`eventLedgerRepository\.${method} must be a function`)
      );
    });
  }
});

test("composition rejects each missing policy authority repository method", async (t) => {
  for (const method of POLICY_REPOSITORY_METHODS) {
    await t.test(`requires ${method}()`, () => {
      const dependencies = createDependencies();
      delete dependencies.policyAuthorityRepository[method];

      assert.throws(
        () => createApplicationComposition(dependencies),
        new RegExp(`policyAuthorityRepository\.${method} must be a function`)
      );
    });
  }
});

test("composition rejects each missing policy information provider", async (t) => {
  for (const method of PIP_METHODS) {
    await t.test(`requires ${method}()`, () => {
      const dependencies = createDependencies();
      delete dependencies.policyInformationProviders[method];

      assert.throws(
        () => createApplicationComposition(dependencies),
        new RegExp(`policyInformationProviders\.${method} must be a function`)
      );
    });
  }
});

test("composition rejects missing policy governance verification", () => {
  const dependencies = createDependencies();
  delete dependencies.policyAuthorityOptions.verifyApprovals;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /policyAuthorityOptions\.verifyApprovals must be a function/
  );
});

test("composition rejects missing decision revocation verification", () => {
  const dependencies = createDependencies();
  dependencies.checkRevocation = undefined;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /checkRevocation must be a function/
  );
});

test("composition rejects missing dependency verification", () => {
  const dependencies = createDependencies();
  dependencies.verifyDependencySnapshot = undefined;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /verifyDependencySnapshot must be a function/
  );
});

test("composition rejects missing obligation verification", () => {
  const dependencies = createDependencies();
  dependencies.verifyObligations = undefined;

  assert.throws(
    () => createApplicationComposition(dependencies),
    /verifyObligations must be a function/
  );
});

test("missing bearer credentials are rejected without resolving identity", async () => {
  const dependencies = createDependencies();
  let identityResolutionAttempts = 0;

  for (const method of [
    "resolveActorByExternalIdentity",
    "resolveTenantForActor",
    "resolveTenantAuthorityRevision",
    "resolveResource",
    "resolveInstitutionMembership",
    "resolvePlatformSystemAuthority",
    "resolveServicePrincipal"
  ]) {
    dependencies.identityAuthorityRepository[method] = () => {
      identityResolutionAttempts += 1;
      throw new Error("Identity resolution must not run.");
    };
  }

  const composition = createApplicationComposition(dependencies);

  const result = await composition.authenticateRequest({
    headers: {}
  });

  assert.equal(result.status, "unauthenticated");
  assert.equal(identityResolutionAttempts, 0);
});
