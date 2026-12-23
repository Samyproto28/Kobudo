import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@kobudo/rules": fileURLToPath(
        new URL("../../packages/rules/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    hookTimeout: 30_000,
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
