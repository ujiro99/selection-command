/*
 * Runs the Remotion CLI, taking an EditSpec with `--spec=<file>`.
 *
 *   yarn dev --spec=specs/a.md
 *   yarn render Edit out/a.mp4 --spec=specs/a.md
 *
 * A Markdown spec is converted to JSON next to it (as `yarn spec:build`)
 * and passed as `--props`. With `studio`, the Markdown is watched and
 * converted again on every save; the Studio reloads the props from the
 * JSON by itself. A JSON spec is passed as it is.
 *
 * Usage: vite-node scripts/remotion.ts <remotion command> [args...]
 */
import { spawn } from "node:child_process"
import { watchFile } from "node:fs"
import { buildSpecFile } from "./spec-file"

/** Take `--spec=<file>` / `--spec <file>` out of the args. */
function takeSpec(args: string[]): { spec?: string; rest: string[] } {
  const rest: string[] = []
  let spec: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg.startsWith("--spec=")) {
      spec = arg.slice("--spec=".length)
    } else if (arg === "--spec") {
      spec = args[++i]
    } else {
      rest.push(arg)
    }
  }
  return { spec, rest }
}

const { spec, rest } = takeSpec(process.argv.slice(2))
const [command] = rest
const args = [...rest]

if (spec !== undefined) {
  if (!spec) {
    console.error("--spec needs a file: --spec=specs/<name>.md")
    process.exit(1)
  }
  if (rest.some((a) => a === "--props" || a.startsWith("--props="))) {
    console.error("Give either --spec or --props, not both.")
    process.exit(1)
  }
  let props = spec
  if (spec.endsWith(".md")) {
    const json = buildSpecFile(spec)
    if (!json) process.exit(1)
    props = json
    if (command === "studio") {
      // Keep the last valid JSON while the Markdown has errors.
      watchFile(spec, { interval: 200 }, () => buildSpecFile(spec))
    }
  }
  args.push(`--props=${props}`)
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
