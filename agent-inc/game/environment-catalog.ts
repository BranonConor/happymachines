/// <reference types="vite/client" />

import { loadEnvironmentDefinition, LIVE_OFFICE_ENVIRONMENT, validateEnvironmentDefinition, validateEnvironmentAssetReferences, type WorldEnvironmentDefinition } from "./environment-content";
import { loadEnvironmentPacks, type EnvironmentPackIssue, type EnvironmentPackSource } from "./environment-packs";
import { validateCatalog, type CatalogValidationRequest, type CatalogValidationResult } from "./environment-catalog-validation";
import { ENVIRONMENT_ASSET_REGISTRY } from "./asset-registry";
import { environmentNavigationIssues } from "./live-layout";
import { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, CUSTOM_ENVIRONMENT_INDEX_KEY,
  ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT, ENVIRONMENT_ACTIVATION_RESULT_KEY,
  customEnvironmentDraftKey } from "./environment-catalog-keys";

export { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, CUSTOM_ENVIRONMENT_INDEX_KEY,
  ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT, ENVIRONMENT_ACTIVATION_RESULT_KEY,
  customEnvironmentDraftKey };

/** Read saved authoring drafts for the live room picker. Invalid in-progress edits fall back to their valid base pack. */
export function loadCustomEnvironmentDrafts(storage: Pick<Storage, "getItem">): WorldEnvironmentDefinition[] {
  let ids: unknown;
  try { ids = JSON.parse(storage.getItem(CUSTOM_ENVIRONMENT_INDEX_KEY) ?? "[]"); }
  catch { return []; }
  if (!Array.isArray(ids)) return [];

  const definitions: WorldEnvironmentDefinition[] = [];
  for (const id of ids.filter((value): value is string => typeof value === "string").slice(-24)) {
    if (!/^happymachines\.custom-[a-z0-9-]+$/.test(id)) continue;
    try {
      const rawBase = JSON.parse(storage.getItem(`${customEnvironmentDraftKey(id)}.base`) ?? "null") as unknown;
      const base = loadEnvironmentDefinition(rawBase);
      if (base.id !== id) continue;
      validateEnvironmentAssetReferences(base, ENVIRONMENT_ASSET_REGISTRY);
      if (environmentNavigationIssues(base).length) continue;

      let definition = base;
      try {
        const rawDraft = JSON.parse(storage.getItem(customEnvironmentDraftKey(id)) ?? "null") as unknown;
        if (rawDraft) {
          const draft = loadEnvironmentDefinition(rawDraft);
          if (draft.id !== id) throw new Error("Draft ID does not match its saved room.");
          validateEnvironmentAssetReferences(draft, ENVIRONMENT_ASSET_REGISTRY);
          const navigationIssue = environmentNavigationIssues(draft)[0];
          if (navigationIssue) throw new Error(navigationIssue.message);
          definition = draft;
        }
      } catch {
        // A partially edited or stale draft should not make the live room unusable.
      }
      validateEnvironmentDefinition(definition);
      definitions.push(definition);
    } catch {
      // Skip malformed local content; built-in room packs remain available.
    }
  }
  return definitions;
}

// New JSON room packs are discovered by filename. The shared validator runs
// before a pack is offered to the read-only workbench preview.
// With `import: "default"`, Vite returns the imported default value itself;
// for `?raw` modules that value is the JSON source string, not `{ default }`.
const packLoaders = import.meta.glob<string>("./environments/*.json", {
  query: "?raw", import: "default",
});
const manifestLoaders = import.meta.glob<string>("./world-content-manifest.json", {
  query: "?raw", import: "default",
});
const manifestLoader = Object.values(manifestLoaders)[0];
const environmentLoadCache = new Map<string, Promise<WorldEnvironmentDefinition | undefined>>();
let catalogCache: Promise<WorldEnvironmentCatalog> | undefined;

class CatalogWorkerUnavailable extends Error {}

async function validateCatalogOffThread(request: CatalogValidationRequest): Promise<CatalogValidationResult> {
  if (typeof Worker === "undefined") return validateCatalog(request);
  let worker: Worker;
  try {
    worker = new Worker(new URL("./environment-catalog-worker.ts", import.meta.url), { type: "module" });
  } catch (error) {
    console.warn("Room catalog validation worker unavailable; validating on the main thread.", error);
    return validateCatalog(request);
  }
  try {
    return await new Promise<CatalogValidationResult>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new CatalogWorkerUnavailable("Room catalog validation worker timed out.")), 30_000);
      worker.onmessage = (event: MessageEvent<{ result?: CatalogValidationResult; error?: string }>) => {
        clearTimeout(timeout);
        if (event.data.error) reject(new Error(event.data.error));
        else if (event.data.result) resolve(event.data.result);
        else reject(new CatalogWorkerUnavailable("Room catalog validation worker returned no result."));
      };
      worker.onerror = event => {
        clearTimeout(timeout);
        reject(new CatalogWorkerUnavailable(event.message || "Room catalog validation worker failed."));
      };
      worker.onmessageerror = () => {
        clearTimeout(timeout);
        reject(new CatalogWorkerUnavailable("Room catalog validation worker returned an unreadable message."));
      };
      try { worker.postMessage(request); }
      catch (error) {
        clearTimeout(timeout);
        reject(new CatalogWorkerUnavailable(`Room catalog validation worker could not start: ${String(error)}`));
      }
    });
  } catch (error) {
    if (!(error instanceof CatalogWorkerUnavailable)) throw error;
    console.warn("Room catalog validation worker unavailable; validating on the main thread.", error);
    return validateCatalog(request);
  } finally {
    worker.terminate();
  }
}

async function loadRuntimeEnvironment(id?: string): Promise<WorldEnvironmentCatalog | WorldEnvironmentDefinition | undefined> {
  if (typeof fetch !== "function") return undefined;
  try {
    const endpoint = id ? `/api/environment-packs?id=${encodeURIComponent(id)}` : "/api/environment-packs";
    const response = await fetch(endpoint, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!response.ok) return undefined;
    const payload = await response.json() as { environment?: unknown; environments?: unknown; issues?: unknown; defaultEnvironmentId?: unknown };
    if (id) {
      if (!payload.environment) return undefined;
      return loadEnvironmentPacks([{ fileName: `${id}.json`, content: payload.environment }])[0];
    }
    if (!Array.isArray(payload.environments)) return undefined;
    const result = await validateCatalogOffThread({ kind: "runtime", environments: payload.environments });
    if (result.kind !== "runtime") throw new Error("Unexpected room catalog validation result.");
    const definitions = result.definitions;
    const byId = new Map(definitions.map(definition => [definition.id, definition]));
    if (!byId.has(LIVE_OFFICE_ENVIRONMENT.id)) byId.set(LIVE_OFFICE_ENVIRONMENT.id, LIVE_OFFICE_ENVIRONMENT);
    const defaultEnvironment = (typeof payload.defaultEnvironmentId === "string" && byId.get(payload.defaultEnvironmentId)) || LIVE_OFFICE_ENVIRONMENT;
    return { defaultEnvironment, environments: [defaultEnvironment, ...[...byId.values()].filter(item => item.id !== defaultEnvironment.id)],
      issues: Array.isArray(payload.issues) ? payload.issues as EnvironmentPackIssue[] : [] };
  } catch {
    return undefined;
  }
}

export type WorldEnvironmentCatalog = {
  defaultEnvironment: WorldEnvironmentDefinition;
  environments: WorldEnvironmentDefinition[];
  issues: EnvironmentPackIssue[];
};

function fileNameFor(path: string): string {
  return path.split("/").at(-1) ?? path;
}

/** Fetch just the requested environment pack, keeping the other room layouts out of startup. */
export function loadWorldEnvironment(id: string): Promise<WorldEnvironmentDefinition | undefined> {
  if (id === LIVE_OFFICE_ENVIRONMENT.id) return Promise.resolve(LIVE_OFFICE_ENVIRONMENT);
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) return Promise.resolve(undefined);
  const cached = environmentLoadCache.get(id);
  if (cached) return cached;
  let pending: Promise<WorldEnvironmentDefinition | undefined>;
  pending = loadRuntimeEnvironment(id).then(runtime => {
    if (runtime) return runtime as WorldEnvironmentDefinition;
    const path = `./environments/${id}.json`;
    const loader = packLoaders[path];
    if (!loader) return undefined;
    return Promise.resolve().then(loader)
      .then(content => loadEnvironmentPacks([{ fileName: `${id}.json`, content }])[0])
      .catch(() => undefined);
  }).then(environment => {
    if (!environment && environmentLoadCache.get(id) === pending) environmentLoadCache.delete(id);
    return environment;
  }).catch(() => {
    if (environmentLoadCache.get(id) === pending) environmentLoadCache.delete(id);
    return undefined;
  });
  environmentLoadCache.set(id, pending);
  return pending;
}

/** Load the manifest-selected room without importing every authored room. */
export async function loadDefaultWorldEnvironment(): Promise<WorldEnvironmentDefinition> {
  try {
    const source = manifestLoader ? await manifestLoader() : "{}";
    const manifest = JSON.parse(source) as { defaultEnvironmentId?: unknown };
    if (typeof manifest.defaultEnvironmentId === "string") {
      const environment = await loadWorldEnvironment(manifest.defaultEnvironmentId);
      if (environment) return environment;
    }
  } catch {
    // A missing or invalid manifest falls back to the built-in office.
  }
  return LIVE_OFFICE_ENVIRONMENT;
}

/** Load and validate all room packs only when the room picker/workbench needs the catalog. */
export function loadWorldEnvironmentCatalog(): Promise<WorldEnvironmentCatalog> {
  if (!catalogCache) {
    let retryAfterTransientFailure = false;
    const pending = (async () => {
      const runtimeCatalog = await loadRuntimeEnvironment();
      if (runtimeCatalog && "environments" in runtimeCatalog) return runtimeCatalog;
      const loaded = await Promise.all(Object.entries(packLoaders)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(async ([path, loader]): Promise<{ source?: EnvironmentPackSource; issue?: EnvironmentPackIssue }> => {
          const fileName = fileNameFor(path);
          try { return { source: { fileName, content: await loader() } }; }
          catch (error) {
            retryAfterTransientFailure = true;
            return { issue: { fileName, message: `Could not load this environment pack: ${error instanceof Error ? error.message : "temporary load failure"}.` } };
          }
        }));
      const packSources = loaded.flatMap(item => item.source ? [item.source] : []);
      const loadIssues = loaded.flatMap(item => item.issue ? [item.issue] : []);
      let manifestSource: string;
      try { manifestSource = manifestLoader ? await manifestLoader() : "{}"; }
      catch (error) {
        retryAfterTransientFailure = true;
        // Keep every room whose own pack loaded available if a deployment has
        // a transient manifest chunk failure. The office remains the safe
        // default until the manifest can be fetched on a later catalog retry.
        manifestSource = JSON.stringify({ version: 1, defaultEnvironmentId: LIVE_OFFICE_ENVIRONMENT.id });
        loadIssues.push({ fileName: "world-content-manifest.json",
          message: `Could not load the environment manifest: ${error instanceof Error ? error.message : "temporary load failure"}.` });
      }
      const result = await validateCatalogOffThread({ kind: "bundled", manifest: manifestSource, sources: packSources });
      if (result.kind !== "bundled") throw new Error("Unexpected room catalog validation result.");
      const inspection = result.inspection;
      const byId = new Map<string, WorldEnvironmentDefinition>();
      for (const definition of inspection.definitions) {
        if (byId.has(definition.id)) throw new Error(`Environment ID is registered more than once: ${definition.id}`);
        byId.set(definition.id, definition);
      }
      if (!byId.has(LIVE_OFFICE_ENVIRONMENT.id)) byId.set(LIVE_OFFICE_ENVIRONMENT.id, LIVE_OFFICE_ENVIRONMENT);
      const defaultEnvironment = (inspection.defaultEnvironmentId && byId.get(inspection.defaultEnvironmentId)) || LIVE_OFFICE_ENVIRONMENT;
      return {
        defaultEnvironment,
        environments: [defaultEnvironment, ...[...byId.values()].filter(environment => environment.id !== defaultEnvironment.id)],
        issues: [...inspection.issues, ...loadIssues],
      };
    })();
    let cached: Promise<WorldEnvironmentCatalog>;
    cached = pending.then(catalog => {
      // The current caller can still use every healthy room, but the retry
      // button must start fresh imports for any failed chunks/manifest.
      if (retryAfterTransientFailure && catalogCache === cached) catalogCache = undefined;
      return catalog;
    }).catch(error => {
      // A total catalog failure is also retryable when the picker/workbench is
      // opened again.
      if (catalogCache === cached) catalogCache = undefined;
      throw error;
    });
    catalogCache = cached;
  }
  return catalogCache;
}

/** Refresh the local authoring catalog after the server adds a durable pack. */
export function refreshWorldEnvironmentCatalog(): Promise<WorldEnvironmentCatalog> {
  catalogCache = undefined;
  return loadWorldEnvironmentCatalog();
}
