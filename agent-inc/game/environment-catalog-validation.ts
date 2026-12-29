import { inspectEnvironmentPackManifest, loadEnvironmentPacks,
  type EnvironmentPackManifestInspection, type EnvironmentPackSource } from "./environment-packs";
import type { WorldEnvironmentDefinition } from "./environment-content";

export type CatalogValidationRequest =
  | { kind: "runtime"; environments: unknown[] }
  | { kind: "bundled"; manifest: string; sources: EnvironmentPackSource[] };
export type CatalogValidationResult =
  | { kind: "runtime"; definitions: WorldEnvironmentDefinition[] }
  | { kind: "bundled"; inspection: EnvironmentPackManifestInspection };

export function validateCatalog(request: CatalogValidationRequest): CatalogValidationResult {
  if (request.kind === "runtime") {
    return { kind: "runtime", definitions: request.environments.map(value => loadEnvironmentPacks([
      { fileName: `${(value as { id?: string }).id}.json`, content: value },
    ])[0]!) };
  }
  return { kind: "bundled", inspection: inspectEnvironmentPackManifest(request.manifest, request.sources) };
}
