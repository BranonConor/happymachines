import { validateCatalog, type CatalogValidationRequest } from "./environment-catalog-validation";

self.onmessage = (event: MessageEvent<CatalogValidationRequest>) => {
  try {
    self.postMessage({ result: validateCatalog(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
