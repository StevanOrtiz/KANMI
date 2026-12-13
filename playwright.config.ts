import { defineConfig } from "@playwright/test";

/** Runs against the browser build, where the data layer is the mock API. */
export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:1420",
    channel: "msedge",
    viewport: { width: 1280, height: 800 },
  },
  webServer: { command: "npm run dev", url: "http://localhost:1420", reuseExistingServer: true },
});
