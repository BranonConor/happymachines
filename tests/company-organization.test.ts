import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COMPANY_CAPABILITIES, COMPANY_DEPARTMENTS, COMPANY_HOME_DEPARTMENTS, companyHomeDepartment,
  hasDepartmentAffinity, inferredOrganizationProfile, isDepartmentId, supportsCompanyCapabilities,
  type DepartmentId,
} from "../shared/company-organization.js";

test("home locations project legacy departments without changing their routing identities", () => {
  assert.deepEqual(COMPANY_HOME_DEPARTMENTS.map(item => item.id), ["product", "design", "engineering"]);
  const expected: Record<DepartmentId, string> = {
    executive: "product", research: "design", design: "design", engineering: "engineering",
    quality: "engineering", operations: "product", product: "product",
  };
  for (const department of COMPANY_DEPARTMENTS) {
    const profile = { homeDepartmentId: department.id, profile: { specialties: ["Engineering"] } };
    assert.equal(companyHomeDepartment(profile), expected[department.id]);
    assert.equal(hasDepartmentAffinity(profile, department.id), true);
    if (department.id !== expected[department.id]) {
      assert.equal(hasDepartmentAffinity(profile, expected[department.id] as DepartmentId), false);
    }
  }
  assert.equal(isDepartmentId("unknown"), false);
  assert.equal(companyHomeDepartment({ profile: { specialties: [] } }), undefined);
  assert.equal(companyHomeDepartment({ homeDepartmentId: "unknown" as DepartmentId,
    profile: { specialties: ["Engineering"] } }), undefined);
});

test("home projection preserves legacy specialty inference and explicit capabilities", () => {
  const profile = { profile: { specialties: [" documentation ", "REVIEW", "research", "Engineering", "UX"] } };
  assert.deepEqual(inferredOrganizationProfile(profile), {
    departmentId: "engineering", capabilities: ["engineering", "research", "quality", "documentation"],
  });
  assert.equal(companyHomeDepartment(profile), "engineering");
  assert.equal(companyHomeDepartment({ profile: { specialties: ["Research"] } }), "design");
  assert.equal(companyHomeDepartment({ profile: { specialties: ["Review"] } }), "engineering");
  assert.equal(companyHomeDepartment({ profile: { specialties: ["Documentation"] } }), "product");
  assert.equal(companyHomeDepartment({ profile: { specialties: ["Researcher", "UX"] } }), undefined);
  for (const capability of COMPANY_CAPABILITIES) {
    const explicit = { homeDepartmentId: "product" as const, capabilities: [capability], profile: profile.profile };
    assert.deepEqual(inferredOrganizationProfile(explicit).capabilities, [capability]);
    assert.equal(supportsCompanyCapabilities(explicit, [capability]), true);
  }
  const empty = { capabilities: [], profile: { specialties: ["Engineering"] } };
  assert.equal(supportsCompanyCapabilities(empty, ["engineering"]), false);
  assert.equal(supportsCompanyCapabilities(empty, []), true);
});
