/** Neon's HTTP driver only talks to Neon; every other Postgres URL goes through node-postgres. */
export function usesNeonHttp(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}
