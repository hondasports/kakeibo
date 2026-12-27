import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "edge-runtime",
    include: [
      "src/**/*.integration.test.ts",
      "convex/**/*.integration.test.ts",
      "shared/**/*.integration.test.ts",
    ],
    restoreMocks: true,
    clearMocks: true,
  },
});
