import dotenv from "dotenv"
import { defineConfig } from "@playwright/test"

dotenv.config({ path: ".env.e2e" })

// Tests of third-party sites (e.g. Amazon), which are slow and unstable.
// They are left out of the default run: `yarn test:e2e:external` runs them.
const EXTERNAL = /@external/

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  retries: 1,
  // Each test launches its own Chrome with a temporary profile (see
  // fixtures.ts), so tests can run in parallel. GitHub-hosted runners have
  // 4 vCPUs: more workers than that slow every test down.
  workers: process.env.CI ? 3 : 4,
  outputDir: "test-results",
  use: {
    screenshot: "only-on-failure",
    // Fail a stuck step in time, with the step in the error, instead of
    // waiting until the test times out.
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  projects: [
    {
      name: "default",
      grepInvert: EXTERNAL,
    },
    {
      name: "external",
      grep: EXTERNAL,
      // Third-party sites may block many requests at once.
      workers: 1,
    },
  ],
})
