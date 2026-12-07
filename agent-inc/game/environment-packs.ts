import { ENVIRONMENT_ASSET_REGISTRY } from "./asset-registry";
import { EnvironmentContentValidationError, loadEnvironmentDefinition, validateEnvironmentAssetReferences, type WorldEnvironmentDefinition } from "./environment-content";
import { environmentNavigationIssues } from "./live-layout";

export type EnvironmentPackSource = { fileName: string; content: unknown };
export type EnvironmentPackIssue = { fileName: string; message: string; path?: string };
export type EnvironmentPackInspection = {
  definitions: WorldEnvironmentDefinition[];
  issues: EnvironmentPackIssue[];
};
export type EnvironmentPackManifest = {
  version: 1;
  defaultEnvironmentId: string;
  /** Optional legacy allowlist. New packs are discovered from the environments folder. */
  environments?: { id: string; fileName: string }[];
};
export type EnvironmentPackManifestInspection = EnvironmentPackInspection & {
  defaultEnvironmentId?: string;
};

function issuePath(message: string): string | undefined {
  if (/duplicate desk IDs/i.test(message)) return "desks[].id";
  if (/desk slots/i.test(message)) return "desks[].slot";
  if (/duplicate workstation positions|finite workstation positions/i.test(message)) return "desks[].position";
  const deskPair = message.match(/workstation footprints overlap: ([^ ]+) and ([^ .]+)\.?$/);
  if (deskPair) return `desks[${deskPair[1]}], desks[${deskPair[2]}]`;
  if (/\bcentral sign references? /i.test(message)) return "sign.assetId";
  const deskApproach = message.match(/\bdesk ([^ ]+) places its approach point/);
  if (deskApproach) return `desks[${deskApproach[1]}].approachPoint`;
  const desk = message.match(/\bdesk ([^ ]+)\b/);
  if (desk) return `desks[${desk[1]}]`;
  const assetReference = message.match(/\b(central sign|workstation object|poster|bookcase|plant|lounge sofa) ([^ ]+)(?: (body|front))? references? /i);
  if (assetReference) {
    const category = assetReference[1].toLowerCase();
    const root = category === "central sign" ? "sign" : category === "workstation object" ? "workstation.objects" :
      category === "poster" ? "wall.posters" : category === "bookcase" ? "wall.bookcases" :
        category === "plant" ? "plants" : "lounge.sofas";
    return `${root}${category === "central sign" ? "" : `[${assetReference[2]}]`}${assetReference[3] ? `.${assetReference[3]}` : ""}.assetId`;
  }

  const locations: Array<[RegExp, string]> = [
    [/content must be a JSON object|Invalid JSON/i, "$"],
    [/version, namespaced id, and name/, "version | id | name"],
    [/room bounds/, "room"],
    [/surface palette/, "surfaces"],
    [/floor recipe/, "floor"],
    [/camera definition/, "camera"],
    [/daylight schedule/, "daylight"],
    [/finite workstation positions|duplicate workstation positions/, "desks[].position"],
    [/duplicate desk IDs/, "desks[].id"],
    [/desk slots/, "desks[].slot"],
    [/workstation footprint|workstation approach point/, "desks[].footprint | desks[].approachPoint"],
    [/desk (.+?) places its approach point/, "desks[$1].approachPoint"],
    [/workstation footprints overlap/, "desks[].footprint"],
    [/wall fixture coordinates|wall fixtures outside/, "wall.windowCenters | wall.structuralSeams | wall.sconceCenters"],
    [/wall section, cap, or trim content/, "wall.sections | wall.cap | wall.trim"],
    [/central sign definition/, "sign"],
    [/window frame geometry|window frames outside/, "wall.window"],
    [/wall seam geometry/, "wall.seam"],
    [/wall sconce geometry|sconces outside/, "wall.sconce"],
    [/wall poster placements/, "wall.posters"],
    [/wall bookcase placements/, "wall.bookcases"],
    [/coffee counter/, "coffee"],
    [/divider geometry or plant positions|divider content outside/, "divider | plants"],
    [/divider structure recipe/, "divider.structure"],
    [/plant placements|plant outside/, "plants[]"],
    [/floor lamp placements|floor lamp outside/, "floorLamps[]"],
    [/floor lamp structure recipe/, "floorLamp"],
    [/lounge rug/, "loungeRugs"],
    [/lounge geometry or seat positions|lounge content outside/, "lounge.seatGroups[].seats | lounge.sofas"],
    [/duplicate placed-content IDs/, "placements[].id (desks, wall, plants, lamps, rugs, coffee cups)"],
    [/missing its workstation definition|workstation definition/, "workstation"],
    [/workstation decoration/, "workstation.decorationKinds | workstation.decorationSlots"],
    [/incomplete or invalid workstation definition/, "workstation.objects | workstation.targets | workstation.decorationKinds"],
  ];
  for (const [pattern, path] of locations) {
    const match = message.match(pattern);
    if (match) return match[1] ? path.replace("$1", match[1]) : path;
  }
  return undefined;
}

/** Inspect room files without making a broken draft take down the live room. */
export function inspectEnvironmentPacks(
  sources: readonly EnvironmentPackSource[], reservedIds: readonly string[] = [],
): EnvironmentPackInspection {
  const issues: EnvironmentPackIssue[] = [];
  const definitions: WorldEnvironmentDefinition[] = [];
  const ids = new Set(reservedIds);

  for (const source of sources) {
    let definition: WorldEnvironmentDefinition;
    try {
      const content = typeof source.content === "string" ? JSON.parse(source.content) as unknown : source.content;
      definition = loadEnvironmentDefinition(content);
      validateEnvironmentAssetReferences(definition, ENVIRONMENT_ASSET_REGISTRY);
      const navigationIssue = environmentNavigationIssues(definition)[0];
      if (navigationIssue) throw new EnvironmentContentValidationError(navigationIssue.path, navigationIssue.message);
    } catch (error) {
      const message = error instanceof SyntaxError ? `Invalid JSON: ${error.message}` :
        error instanceof Error ? error.message : "Could not load room content.";
      const path = error instanceof EnvironmentContentValidationError ? error.path : issuePath(message);
      issues.push({ fileName: source.fileName, message, ...(path ? { path } : {}) });
      continue;
    }

    const expectedId = source.fileName.replace(/\.json$/i, "");
    let valid = true;
    if (definition.id !== expectedId) {
      issues.push({ fileName: source.fileName,
        message: `Room ID "${definition.id}" must match its filename ("${expectedId}").`, path: "id" });
      valid = false;
    }
    if (ids.has(definition.id)) {
      issues.push({ fileName: source.fileName, message: `Duplicate room ID "${definition.id}".`, path: "id" });
      valid = false;
    } else if (valid) {
      ids.add(definition.id);
    }
    if (valid) definitions.push(definition);
  }

  return { definitions, issues };
}

/** Strict loader for commands that must reject every invalid authored room. */
export function loadEnvironmentPacks(
  sources: readonly EnvironmentPackSource[], reservedIds: readonly string[] = [],
): WorldEnvironmentDefinition[] {
  const result = inspectEnvironmentPacks(sources, reservedIds);
  if (result.issues.length) {
    throw new Error(`Room pack validation failed:\n${result.issues.map((issue) =>
      `- ${issue.fileName}${issue.path ? ` (${issue.path})` : ""}: ${issue.message}`).join("\n")}`);
  }
  return result.definitions;
}

/** Inspect discovered room packs, while retaining support for older explicit catalogs. */
export function inspectEnvironmentPackManifest(
  manifestSource: unknown,
  sources: readonly EnvironmentPackSource[],
  reservedIds: readonly string[] = [],
): EnvironmentPackManifestInspection {
  const fileName = "world-content-manifest.json";
  const issues: EnvironmentPackIssue[] = [];
  let manifest: unknown = manifestSource;
  try {
    if (typeof manifestSource === "string") manifest = JSON.parse(manifestSource) as unknown;
  } catch (error) {
    return { definitions: [], issues: [{ fileName, message: `Invalid JSON: ${error instanceof Error ? error.message : "parse error"}`, path: "$" }] };
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { definitions: [], issues: [{ fileName, message: "Manifest must be a JSON object.", path: "$" }] };
  }
  const value = manifest as Record<string, unknown>;
  if (value.version !== 1) issues.push({ fileName, message: "Manifest version must be 1.", path: "version" });
  if (typeof value.defaultEnvironmentId !== "string" || !value.defaultEnvironmentId.trim()) {
    issues.push({ fileName, message: "Manifest needs a default environment ID.", path: "defaultEnvironmentId" });
  }
  // The manifest only needs to name the default room. Pack files are already
  // discovered from the environment folder, so authors do not need to update
  // a second list when adding a room. Keep the old allowlist format readable
  // for existing checkouts and external tooling.
  if (value.environments === undefined) {
    const inspected = inspectEnvironmentPacks(sources, reservedIds);
    issues.push(...inspected.issues);
    const defaultEnvironmentId = typeof value.defaultEnvironmentId === "string" ? value.defaultEnvironmentId : undefined;
    if (defaultEnvironmentId && !reservedIds.includes(defaultEnvironmentId) &&
      !inspected.definitions.some(definition => definition.id === defaultEnvironmentId)) {
      issues.push({ fileName, message: `Default environment "${defaultEnvironmentId}" is not a valid discovered environment.`, path: "defaultEnvironmentId" });
    }
    return { definitions: inspected.definitions, issues, ...(defaultEnvironmentId ? { defaultEnvironmentId } : {}) };
  }
  if (!Array.isArray(value.environments)) {
    issues.push({ fileName, message: "Manifest environments must be an array when provided.", path: "environments" });
    return { definitions: [], issues };
  }

  const seenFiles = new Set<string>();
  const seenIds = new Set<string>(reservedIds);
  const sourceByFile = new Map(sources.map(source => [source.fileName, source]));
  const listedSources: EnvironmentPackSource[] = [];
  for (const [index, entry] of value.environments.entries()) {
    const path = `environments[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      issues.push({ fileName, message: "Environment entries must contain an ID and file name.", path });
      continue;
    }
    const item = entry as Record<string, unknown>;
    const id = item.id;
    const packFile = item.fileName;
    if (typeof id !== "string" || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) {
      issues.push({ fileName, message: "Environment IDs must use lowercase letters, digits, dots, or hyphens.", path: `${path}.id` });
      continue;
    }
    if (typeof packFile !== "string" || !/^[a-z0-9][a-z0-9.-]*\.json$/.test(packFile)) {
      issues.push({ fileName, message: "Environment file names must be simple JSON file names.", path: `${path}.fileName` });
      continue;
    }
    if (seenIds.has(id)) issues.push({ fileName, message: `Duplicate environment ID "${id}".`, path: `${path}.id` });
    seenIds.add(id);
    if (seenFiles.has(packFile)) issues.push({ fileName, message: `Environment file "${packFile}" is listed more than once.`, path: `${path}.fileName` });
    seenFiles.add(packFile);
    const source = sourceByFile.get(packFile);
    if (!source) {
      issues.push({ fileName, message: `Listed environment file "${packFile}" was not found.`, path: `${path}.fileName` });
      continue;
    }
    if (id !== packFile.replace(/\.json$/i, "")) {
      issues.push({ fileName, message: `Environment ID "${id}" must match its file name.`, path: `${path}.id` });
      continue;
    }
    listedSources.push(source);
  }
  for (const source of sources) {
    if (!seenFiles.has(source.fileName)) issues.push({ fileName, message: `Environment file "${source.fileName}" is missing from the manifest.`, path: "environments" });
  }
  const inspected = inspectEnvironmentPacks(listedSources, reservedIds);
  const definitions = inspected.definitions.filter(definition => {
    const entry = (value.environments as unknown[]).find(candidate => candidate && typeof candidate === "object" &&
      (candidate as Record<string, unknown>).id === definition.id) as Record<string, unknown> | undefined;
    if (entry && entry.id !== definition.id) {
      issues.push({ fileName, message: `Manifest ID for "${String(entry.fileName)}" does not match the room ID "${definition.id}".`, path: "environments" });
      return false;
    }
    return true;
  });
  issues.push(...inspected.issues);
  const defaultEnvironmentId = typeof value.defaultEnvironmentId === "string" ? value.defaultEnvironmentId : undefined;
  if (defaultEnvironmentId && !reservedIds.includes(defaultEnvironmentId) && !definitions.some(definition => definition.id === defaultEnvironmentId)) {
    issues.push({ fileName, message: `Default environment "${defaultEnvironmentId}" is not a valid discovered environment.`, path: "defaultEnvironmentId" });
  }
  return { definitions, issues, ...(defaultEnvironmentId ? { defaultEnvironmentId } : {}) };
}

/** Strict counterpart used by build-time world validation. */
export function loadEnvironmentPackManifest(
  manifestSource: unknown,
  sources: readonly EnvironmentPackSource[],
  reservedIds: readonly string[] = [],
): EnvironmentPackManifestInspection {
  const result = inspectEnvironmentPackManifest(manifestSource, sources, reservedIds);
  if (result.issues.length) {
    throw new Error(`Room manifest validation failed:\n${result.issues.map(issue => `- ${issue.fileName}${issue.path ? ` (${issue.path})` : ""}: ${issue.message}`).join("\n")}`);
  }
  return result;
}
