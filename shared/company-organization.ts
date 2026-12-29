export const COMPANY_DEPARTMENTS = [
  { id: "executive", label: "Executive", defaultCapabilities: ["coordination", "planning"] },
  { id: "research", label: "Research", defaultCapabilities: ["research", "documentation"] },
  { id: "design", label: "Design", defaultCapabilities: ["design", "accessibility"] },
  { id: "engineering", label: "Engineering", defaultCapabilities: ["engineering", "infrastructure"] },
  { id: "quality", label: "Quality", defaultCapabilities: ["quality", "security"] },
  { id: "operations", label: "Operations", defaultCapabilities: ["operations", "documentation"] },
] as const;

export const COMPANY_DEPARTMENT_IDS = COMPANY_DEPARTMENTS.map(department => department.id) as [
  "executive", "research", "design", "engineering", "quality", "operations",
];
export type DepartmentId = typeof COMPANY_DEPARTMENTS[number]["id"];

export const COMPANY_CAPABILITIES = [
  "accessibility", "coordination", "design", "documentation", "engineering",
  "infrastructure", "operations", "planning", "quality", "research", "security",
] as const;

export type CompanyCapability = typeof COMPANY_CAPABILITIES[number];

const departmentIds = new Set<string>(COMPANY_DEPARTMENTS.map(department => department.id));
const capabilityIds = new Set<string>(COMPANY_CAPABILITIES);

export function isDepartmentId(value: unknown): value is DepartmentId {
  return typeof value === "string" && departmentIds.has(value);
}

export function isCompanyCapability(value: unknown): value is CompanyCapability {
  return typeof value === "string" && capabilityIds.has(value);
}

const legacySpecialties = [
  { specialty: "Engineering", departmentId: "engineering", capability: "engineering" },
  { specialty: "Research", departmentId: "research", capability: "research" },
  { specialty: "Review", departmentId: "quality", capability: "quality" },
  { specialty: "Documentation", departmentId: "operations", capability: "documentation" },
] as const;

/** Resolve only known legacy specialties; free-form titles and labels are not policy inputs. */
export function inferredOrganizationProfile(profile: {
  homeDepartmentId?: DepartmentId;
  capabilities?: CompanyCapability[];
  profile: { specialties: readonly string[] };
}): { departmentId?: DepartmentId; capabilities: CompanyCapability[] } {
  const inferred = legacySpecialties.filter(item => profile.profile.specialties.some(specialty =>
    specialty.trim().toLocaleLowerCase() === item.specialty.toLocaleLowerCase()));
  return {
    departmentId: profile.homeDepartmentId ?? inferred[0]?.departmentId,
    capabilities: profile.capabilities ?? [...new Set(inferred.map(item => item.capability))],
  };
}

export function supportsCompanyCapabilities(profile: {
  homeDepartmentId?: DepartmentId;
  capabilities?: CompanyCapability[];
  profile: { specialties: readonly string[] };
}, required: readonly CompanyCapability[] | undefined): boolean {
  if (!required?.length) return true;
  const available = new Set(inferredOrganizationProfile(profile).capabilities);
  return required.every(capability => available.has(capability));
}

export function hasDepartmentAffinity(profile: {
  homeDepartmentId?: DepartmentId;
  capabilities?: CompanyCapability[];
  profile: { specialties: readonly string[] };
}, requested: DepartmentId | undefined): boolean {
  return requested !== undefined && inferredOrganizationProfile(profile).departmentId === requested;
}
