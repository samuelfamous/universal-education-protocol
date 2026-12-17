import test from "node:test";
import assert from "node:assert/strict";
import { createOmniEdDomainCatalog } from "../../src/domain/omnied-domain-catalog.mjs";

test("every command of an institution-owned domain requires tenant_id and institution_id", () => {
  const catalog = createOmniEdDomainCatalog();
  let checked = 0;
  for (const domain of catalog.listDomains()) {
    if (domain.contract.authority.decision_owner !== "institution") continue;
    for (const cap of Object.values(domain.contract.capabilities.commands)) {
      assert.ok(cap.required_fields.includes("tenant_id"), `${domain.domain_id}.${cap.name}`);
      assert.ok(cap.required_fields.includes("institution_id"), `${domain.domain_id}.${cap.name} must require institution_id`);
      checked += 1;
    }
  }
  assert.ok(checked > 0);
});

test("commands that gained institution_id are versioned as a breaking change", () => {
  const catalog = createOmniEdDomainCatalog();
  const preexisting = new Set(["register_membership", "revoke_membership", "publish_policy_revision", "configure_academic_term", "enroll_learner", "generate_compliance_report"]);
  // Commands introduced after that change start at 1.0.0 with institution_id
  // already required (item 98: record_policy_approval).
  const introducedLater = new Set(["record_policy_approval"]);
  for (const domain of catalog.listDomains()) {
    if (domain.contract.authority.decision_owner !== "institution") continue;
    for (const cap of Object.values(domain.contract.capabilities.commands)) {
      if (preexisting.has(cap.name)) continue;
      if (introducedLater.has(cap.name)) {
        assert.equal(cap.version, "1.0.0", `${domain.domain_id}.${cap.name} is a new command`);
        continue;
      }
      assert.equal(cap.version.split(".")[0], "2", `${domain.domain_id}.${cap.name} should be a new major version`);
    }
  }
});

test("platform-owned device trust commands stay tenant-scoped only", () => {
  const catalog = createOmniEdDomainCatalog();
  const platformOwned = catalog.listDomains().filter((d) => d.contract.authority.decision_owner === "platform");
  assert.ok(platformOwned.length > 0);
  for (const d of platformOwned) {
    for (const cap of Object.values(d.contract.capabilities.commands)) {
      assert.ok(!cap.required_fields.includes("institution_id"));
    }
  }
});
