/*
 * Runs the Remotion CLI, taking an EditSpec with `--spec=<file>`.
 *
 *   yarn dev --spec=specs/a.md
 *   yarn render Edit out/a.mp4 --spec=specs/a.md
 *   yarn render Edit out/a-ja.mp4 --spec=specs/a.md --locale=ja
 *   yarn dev --spec=specs/a.md --youtube
 *
 * The Markdown spec is converted to JSON next to it (as `yarn spec:build`)
 * and passed as `--props`. With `studio`, the Markdown is watched and
 * converted again on every save; the Studio reloads the props from the
 * JSON by itself.
 *
 * `--locale=<ja|zh>` sets the language of the titles and captions; the
 * JSON is then written as specs/a.<locale>.json. `--youtube` shows the
 * YouTube edition instead (English, no captions; specs/a.youtube.json).
 *
 * Usage: vite-node scripts/remotion.ts <remotion command> [args...]
 */
import { spawn } from "node:child_process"
import { watchFile } from "node:fs"
import { LOCALES, isLocale } from "../src/i18n/locales"
import { buildSpecFile } from "./spec-file"

/** Take `--<name>=<value>` / `--<name> <value>` out of the args. */
function takeOption(
  args: string[],
  name: string,
): { value?: string; rest: string[] } {
  const rest: string[] = []
  let value: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg.startsWith(`--${name}=`)) {
      value = arg.slice(`--${name}=`.length)
    } else if (arg === `--${name}`) {
      value = args[++i] ?? ""
    } else {
      rest.push(arg)
    }
  }
  return { value, rest }
}

const { value: spec, rest: withLocale } = takeOption(
  process.argv.slice(2),
  "spec",
)
const { value: localeArg, rest: withYouTube } = takeOption(withLocale, "locale")
const youtube = withYouTube.includes("--youtube")
const rest = withYouTube.filter((a) => a !== "--youtube")
const [command] = rest
const args = [...rest]

if (localeArg !== undefined && !isLocale(localeArg)) {
  console.error(`--locale must be one of ${LOCALES.join(", ")}`)
  process.exit(1)
}
const locale = localeArg as (typeof LOCALES)[number] | undefined
if ((locale || youtube) && spec === undefined) {
  console.error("--locale and --youtube need a spec: --spec=specs/<name>.md")
  process.exit(1)
}
if (locale && youtube) {
  console.error("Give either --locale or --youtube (always English).")
  process.exit(1)
}
const variant = { locale, youtube }

if (spec !== undefined) {
  if (!spec.endsWith(".md")) {
    console.error("--spec needs a Markdown file: --spec=specs/<name>.md")
    process.exit(1)
  }
  if (rest.some((a) => a === "--props" || a.startsWith("--props="))) {
    console.error("Give either --spec or --props, not both.")
    process.exit(1)
  }
  const json = buildSpecFile(spec, variant)
  if (!json) process.exit(1)
  if (command === "studio") {
    // Keep the last valid JSON while the Markdown has errors.
    watchFile(spec, { interval: 200 }, () => buildSpecFile(spec, variant))
  }
  args.push(`--props=${json}`)
}

const child = spawn("remotion", args, { stdio: "inherit" })
child.on("error", (e) => {
  console.error(`Failed to start remotion: ${e.message}`)
  process.exit(1)
})
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 1)
})
