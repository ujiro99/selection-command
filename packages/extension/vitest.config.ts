import fs from "fs"
import { defineConfig, mergeConfig } from "vitest/config"
import { resolve } from "path"
import packageJson from "./package.json"
import rootConfig from "../../vitest.config"

export default mergeConfig(
  rootConfig,
  defineConfig({
    test: {
      setupFiles: ["./src/test/setup.ts"],
      exclude: ["**/node_modules/**", "**/e2e/**"],
      // Blank out the GA4 keys a local .env may hold, so unit tests never
      // send analytics events. Tests that need them stub them explicitly.
      env: {
        VITE_MEASUREMENT_ID: "",
        VITE_API_SECRET: "",
      },
    },
    define: {
      __APP_NAME__: JSON.stringify(packageJson.name),
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __AI_SERVICES_JSON__: fs.readFileSync(
        resolve(__dirname, "../pages/public/data/ai-services.json"),
        "utf-8",
      ),
    },
    resolve: {
      alias: {
        "@": resolve(__dirname, "./src"),
        "@shared": resolve(__dirname, "../shared/src"),
        "@import-if": resolve(__dirname, "./src/test/__mocks__/import-if"),
      },
    },
  }),
)
