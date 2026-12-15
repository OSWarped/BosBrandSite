import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Next.js enforces `server-only` at build time; it is a no-op in unit tests.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // The deploy runs these tests with the server's settings loaded. Unit tests
    // must never read (or depend on the schema of) the live database, so they
    // always use the product files; database tests make their own databases.
    env: { PRODUCT_SOURCE: "files", DATABASE_PATH: "" },
    // Vitest 5's file-system module cache (node_modules/.vitest-cache) went
    // stale after source changes, failing every file with "failed to find the
    // current suite". Turned off; the cold-start cost is small here.
    fsModuleCache: false,
  },
});
