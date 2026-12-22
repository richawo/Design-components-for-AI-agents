import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  // Several suites read every article in every language. They take 3 to 5 seconds
  // on a busy machine, so the default 5-second limit failed them at random.
  test: { testTimeout: 20_000, include: ["tests/**/*.test.ts"], environment: "node" },
});
