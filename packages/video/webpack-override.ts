import path from "node:path"
import type { WebpackOverrideFn } from "@remotion/bundler"

/**
 * Brand assets (marks, colors) come from the shared package's source, as in
 * the extension and the pages (see tsconfig.json "paths"). Used by the
 * Remotion CLI / Studio (remotion.config.ts) and scripts/export.ts.
 *
 * `packageDir` is packages/video. It is passed in because Remotion bundles
 * remotion.config.ts, so `__dirname` there is not this directory.
 */
export function createWebpackOverride(packageDir: string): WebpackOverrideFn {
  return (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...config.resolve?.alias,
        "@shared": path.resolve(packageDir, "../shared/src"),
      },
    },
  })
}
