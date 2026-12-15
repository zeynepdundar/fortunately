const ANALYSIS_PATH =
  /^\/analyses\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where Profile may send the visitor after saving: only an analysis page of this app.
 * Anything else (another site, "//host", a query string) is dropped, so the
 * parameter cannot be used as an open redirect.
 */
export function analysisReturnPath(value: unknown): string | null {
  return typeof value === "string" && ANALYSIS_PATH.test(value) ? value : null;
}

/** The analysis page with matching started on arrival. */
export function matchOnArrival(path: string): string {
  return `${path}?match=1`;
}
