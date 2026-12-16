// Restrict both targets to the local Compose pair. Query parameters can
// override the database or host in the PostgreSQL driver.
export function testDatabaseUrl(env: NodeJS.ProcessEnv): string {
  function target(key: string, database: string) {
    const url = URL.parse(env[key] ?? "");
    if (!url || !["postgres:", "postgresql:"].includes(url.protocol)
        || url.host !== "127.0.0.1:5432" || url.pathname !== "/" + database
        || url.search || url.hash) {
      throw new Error(`Unsafe ${key}: expected local Compose database ${database}`);
    }
    return url.href;
  }

  target("DATABASE_URL", "cookbook");
  return target("TEST_DATABASE_URL", "cookbook_test");
}
