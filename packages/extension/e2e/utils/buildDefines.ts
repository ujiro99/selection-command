import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

// Defines the build-time constants that vite.config.ts injects, so that the
// Playwright test runner can load modules that read them, e.g.
// defaultSettings.ts through aiPromptFallback.ts. Import this before them.
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const g = globalThis as Record<string, unknown>
g.__AI_SERVICES_JSON__ ??= JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "../../../pages/public/data/ai-services.json"),
    "utf-8",
  ),
)

/**
 * The version of the extension, which __APP_VERSION__ gives in the build.
 * VERSION in const.ts may have been read as "0.0.0" before this module ran,
 * so settings written by the tests take their version from here: an older
 * settingVersion makes the extension migrate them on read.
 */
export const APP_VERSION: string = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../package.json"), "utf-8"),
).version
