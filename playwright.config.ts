import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: ".next/test-results",
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:34321" },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 34321",
    url: "http://127.0.0.1:34321/api/health",
    timeout: 15000,
  },
});
