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
