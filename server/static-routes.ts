const APP_ROUTES = new Set(["/", "/design", "/workbench", "/workbench/activity"]);

export function staticPathForRequest(requestPath: string): string {
  const appRoute = requestPath.replace(/\/$/, "") || "/";
  return APP_ROUTES.has(appRoute) ? "/index.html" : requestPath;
}
