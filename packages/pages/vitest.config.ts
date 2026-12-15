import { defineConfig, mergeConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import { createRequire } from "module"
import { dirname, resolve } from "path"
import rootConfig from "../../vitest.config"

const require = createRequire(import.meta.url)

/**
 * This package uses React 19, while the workspace root (hoisted for the
 * extension) has React 18. React libraries installed at the root would load
 * the root copy, mixing two Reacts in one render. Pin `react` and
 * `react-dom` to this package's copy, and load those libraries through Vite
 * from their ESM builds so the pin applies to their imports too.
 */
const localDir = (name: string) => resolve(__dirname, "node_modules", name)

/** ESM entry of a package without an `exports` map (its `module` field). */
const esmEntry = (name: string) => {
  const pkgJson = require.resolve(`${name}/package.json`, {
    paths: [__dirname],
  })
  return resolve(dirname(pkgJson), require(pkgJson).module)
}

const REACT_LIBRARIES = ["@testing-library/react", "lucide-react"]

export default mergeConfig(
  rootConfig,
  defineConfig({
    plugins: [react()] as any,
    test: {
      setupFiles: [resolve(__dirname, "./src/test/setup.ts")],
      server: {
        deps: {
          inline: [/@testing-library\/react/, /@radix-ui\//, /lucide-react/],
        },
      },
      coverage: {
        exclude: [
          ...(rootConfig.test?.coverage?.exclude || []),
          "next.config.mjs",
        ],
      },
    },
    resolve: {
      alias: [
        { find: "@", replacement: resolve(__dirname, "./src") },
        { find: "@shared", replacement: resolve(__dirname, "../shared/src") },
        ...REACT_LIBRARIES.map((name) => ({
          find: new RegExp(`^${name}$`),
          replacement: esmEntry(name),
        })),
        {
          find: /^react-dom(\/.*)?$/,
          replacement: `${localDir("react-dom")}$1`,
        },
        { find: /^react(\/.*)?$/, replacement: `${localDir("react")}$1` },
      ],
    },
  }),
)
