import { beforeEach } from "vitest";
import { createClient } from "@libsql/client";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { initDb, setDbForTests } from "@/lib/db";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

// Each test gets a fresh, seeded SQLite database in a temp directory.
beforeEach(async () => {
  resetRateLimitsForTests();
  const dir = mkdtempSync(path.join(tmpdir(), "ajaia-docs-test-"));
  const client = createClient({ url: `file:${path.join(dir, "test.db")}` });
  await initDb(client);
  setDbForTests(client);
});
