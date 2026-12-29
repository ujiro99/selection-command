import fs from "fs"
import path from "path"
import { defineConfig, loadEnv } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { crx } from "@crxjs/vite-plugin"
import { sentryVitePlugin } from "@sentry/vite-plugin"
import manifest from "./manifest.json"
import cssInjectedByJsPlugin from "vite-plugin-css-injected-by-js"
import viteTouchCss from "./src/lib/vite-plugin-touch-css"
import removeCssFromContentScript from "./src/lib/vite-plugin-manifest"
import refreshLocales from "./src/lib/vite-plugin-refresh-locales"
import publicScript from "./src/lib/vite-plugin-public-script"
import packageJson from "./package.json"
import { importIfPlugin } from "./src/lib/vite-plugin-import-if"
import { CONTENT_SCRIPT_CSS_PLACEHOLDER } from "./src/lib/contentScriptCss"
import shadowDomProperties from "./src/lib/postcss-shadow-dom-properties"

// Cloudflare branch previews of the Hub. Only development and e2e builds accept
// messages from them; the exact origin is checked in src/services/hub/hubOrigin.ts.
const HUB_PREVIEW_MATCH = "https://*.siro-cola.workers.dev/*"

const shouldUploadSourcemaps = process.env.UPLOAD_SOURCEMAP_TO_SENTRY === "true"

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isWatchMode = process.argv.includes("--watch")
  const env = loadEnv(mode, process.cwd(), "")

  const isProduction = mode === "production"
  const isDevelopment = mode === "development"
  const allowHubPreview = isDevelopment || mode === "e2e"
  // EXTENSION_KEY is the public key from the .crx file. Setting it in manifest.json
  // pins the Chrome extension ID so it stays consistent across installs and updates.
  const extensionKey = !isDevelopment ? env.EXTENSION_KEY : undefined

  // The version lives only in package.json; manifest.json has none.
  // Chrome accepts only 1 to 4 dot-separated integers (0-65535), so an npm
  // pre-release such as "1.6.1-0" must fail here rather than in Chrome.
  const { version } = packageJson
  if (
    !/^\d+(\.\d+){0,3}$/.test(version) ||
    version.split(".").some((part) => Number(part) > 65535)
  ) {
    throw new Error(
      `Invalid extension version in package.json: "${version}". ` +
        "Use 1 to 4 dot-separated integers (0-65535).",
    )
  }
  const baseManifest = {
    ...manifest,
    version,
    ...(extensionKey ? { key: extensionKey } : {}),
  }

  const activeManifest = isProduction
    ? {
        ...baseManifest,
        content_scripts: manifest.content_scripts.map((cs) => ({
          ...cs,
          matches: cs.matches.filter((m) => !m.includes("localhost")),
        })),
        externally_connectable: {
          ...manifest.externally_connectable,
          matches: manifest.externally_connectable.matches.filter(
            (m) => !m.includes("localhost"),
          ),
        },
      }
    : {
        ...baseManifest,
        externally_connectable: {
          ...manifest.externally_connectable,
          matches: [
            ...manifest.externally_connectable.matches,
            ...(allowHubPreview ? [HUB_PREVIEW_MATCH] : []),
          ],
        },
      }

  const plugins = [
    react(),
    tailwindcss(),
    crx({ manifest: activeManifest }),
    ...importIfPlugin({ mode }),
    viteTouchCss({
      cssFilePaths: [path.resolve(__dirname, "src/components/App.css")],
      watchRegexp: /src/,
    }),
    removeCssFromContentScript(),
    refreshLocales(),
    publicScript(["/theme-init.js"]),
  ]

  if (mode === "development") {
    plugins.push(
      cssInjectedByJsPlugin({
        dev: {
          enableDev: true,
        },
        injectCodeFunction: (cssCode: string, options) => {
          const upsertCss = (root: ShadowRoot | HTMLHeadElement) => {
            const fileName = options
              .attributes!["data-vite-dev-id"].split("/")
              .pop() as string
            options.attributes!["data-vite-dev-id"] = fileName
            const newCssNode = document.createTextNode(cssCode)
            let style = root.querySelector(
              `style[data-vite-dev-id='${fileName}']`,
            )
            if (style == null) {
              // case 1. Create a new style element.
              style = document.createElement("style")
              for (const attr in options.attributes) {
                style.setAttribute(attr, options.attributes[attr])
              }
              style.appendChild(newCssNode)
              root.appendChild(style)
            } else {
              // case 2. Update the existing style element.
              const oldTextNode = style.firstChild
              if (oldTextNode) {
                style.replaceChild(newCssNode, oldTextNode)
              }
            }
          }
          setTimeout(() => {
            try {
              if (
                typeof document != "undefined" &&
                options.attributes != null
              ) {
                const root =
                  document.getElementById("selection-command")?.shadowRoot ??
                  document.head // Option page
                upsertCss(root)
              }
            } catch (e) {
              console.error("vite-plugin-css-injected-by-js", e)
            }
          }, 0)
        },
      }),
    )
  }

  // For Sentry sourcemap upload
  if (shouldUploadSourcemaps) {
    plugins.push(
      sentryVitePlugin({
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: "ujiro99",
        project: "selection-command",
        sourcemaps: {
          filesToDeleteAfterUpload: ["./dist/**/*.js.map"],
        },
      }),
    )
  }

  return {
    plugins,
    define: {
      __APP_NAME__: JSON.stringify(packageJson.name),
      __APP_VERSION__: JSON.stringify(packageJson.version),
      __AI_SERVICES_JSON__: fs.readFileSync(
        path.resolve(__dirname, "../pages/public/data/ai-services.json"),
        "utf-8",
      ),
      // Replaced with the real content_script CSS file list post-build.
      // See src/lib/contentScriptCss.ts.
      __CONTENT_SCRIPT_CSS_FILES__: JSON.stringify([
        CONTENT_SCRIPT_CSS_PLACEHOLDER,
      ]),
    },
    css: {
      postcss: {
        // Tailwind CSS v4 relies on `@property`, which Chrome ignores inside
        // the content script's Shadow DOM. See postcss-shadow-dom-properties.
        plugins: [shadowDomProperties()],
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        "@shared": path.resolve(__dirname, "../shared/src"),
      },
    },
    esbuild: {
      // Remove console statements except error/warn in production
      pure:
        mode === "production"
          ? [
              "console.log",
              "console.debug",
              "console.info",
              "console.trace",
              "console.dir",
              "console.count",
              "console.countReset",
              "console.group",
              "console.groupCollapsed",
              "console.groupEnd",
              "console.time",
              "console.timeEnd",
              "console.timeLog",
            ]
          : [],
    },
    build: {
      sourcemap: shouldUploadSourcemaps, // For Sentry
      emptyOutDir: !isWatchMode, // prevent deleting the dist folder when running in watch mode
      rollupOptions: {
        input: {
          offscreenClipboard: "src/offscreen_clipboard.html",
          onboarding: "src/onboarding_page.html",
          sidePanelRelay: "src/side_panel_relay.html",
          hoverCardWindow: "src/hover_card_window.html",
        },
      },
    },
  }
})
