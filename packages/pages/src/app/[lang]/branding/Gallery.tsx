"use client"

import {
  createContext,
  useContext,
  useState,
  type CSSProperties,
  type ReactElement,
} from "react"
import {
  ASSETS,
  COLORS,
  DEFAULT_TUNING,
  MANIFEST_EXAMPLE,
  TUNING_FIELDS,
  getAsset,
  svgOf,
  type Asset,
  type SvgNode,
  type Tuning,
} from "./assets"
import { ChevronRight } from "lucide-react"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import css from "./gallery.module.css"

const TuningContext = createContext<Tuning>(DEFAULT_TUNING)

// Expose the brand colors to the stylesheet so it never hardcodes them.
const BRAND_COLOR_VARS = {
  "--brand-graphite": COLORS.graphite,
  "--brand-white": COLORS.white,
} as CSSProperties

function svgBlob(asset: Asset, tuning: Tuning, size?: number) {
  return new Blob([svgOf(asset, size, tuning)], {
    type: "image/svg+xml;charset=utf-8",
  })
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
}

/** Rasterize the SVG directly, preserving alpha and exact pixel dimensions. */
async function exportPng(asset: Asset, tuning: Tuning, size: number) {
  const url = URL.createObjectURL(svgBlob(asset, tuning, size))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Canvas is unavailable")
    context.drawImage(image, 0, 0, size, size)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result)
        else reject(new Error("PNG export failed"))
      }, "image/png")
    })
    download(blob, `${asset.id}-${size}.png`)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function SvgElement({ node }: { node: SvgNode }): ReactElement {
  const Tag = node.tag
  return (
    <Tag {...node.attrs}>
      {node.children?.map((child, i) => (
        <SvgElement key={i} node={child} />
      ))}
    </Tag>
  )
}

/** Render the asset as inline SVG, built from the same tree as the export. */
function Mark({ asset, size }: { asset: Asset; size: number }) {
  const tuning = useContext(TuningContext)
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${asset.viewBox} ${asset.viewBox}`}
      role="img"
      aria-label={asset.title}
    >
      {asset.body(tuning).map((node, i) => (
        <SvgElement key={i} node={node} />
      ))}
    </svg>
  )
}

function TuningPanel({
  tuning,
  onChange,
}: {
  tuning: Tuning
  onChange: (tuning: Tuning) => void
}) {
  const groups = [...new Set(TUNING_FIELDS.map((field) => field.group))]
  return (
    <section className={css.tuning} aria-label="Adjustments">
      {groups.map((group) => (
        <fieldset key={group} className={css.tuningGroup}>
          <legend>{group}</legend>
          {TUNING_FIELDS.filter((field) => field.group === group).map(
            (field) => {
              const id = `tuning-${field.key}`
              const update = (value: number) => {
                if (Number.isFinite(value)) {
                  onChange({ ...tuning, [field.key]: value })
                }
              }
              return (
                <div key={field.key} className={css.tuningRow}>
                  <label htmlFor={id}>{field.label}</label>
                  <input
                    id={id}
                    type="range"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={tuning[field.key]}
                    onChange={(e) => update(e.target.valueAsNumber)}
                  />
                  <input
                    type="number"
                    aria-label={`${group} ${field.label}`}
                    step={field.step}
                    value={tuning[field.key]}
                    onChange={(e) => update(e.target.valueAsNumber)}
                  />
                </div>
              )
            },
          )}
        </fieldset>
      ))}
      <div className={css.tuningFooter}>
        <button type="button" onClick={() => onChange(DEFAULT_TUNING)}>
          Reset
        </button>
        <pre className={css.code}>{JSON.stringify(tuning, null, 2)}</pre>
      </div>
    </section>
  )
}

export function Gallery() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [dark, setDark] = useState(false)
  const [tuning, setTuning] = useState<Tuning>(DEFAULT_TUNING)

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError("")
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed")
    } finally {
      setBusy(false)
    }
  }

  const exportManifest = () =>
    download(
      new Blob([JSON.stringify(MANIFEST_EXAMPLE, null, 2) + "\n"], {
        type: "application/json",
      }),
      "manifest-example.json",
    )

  const exportAll = () =>
    run(async () => {
      const failed: string[] = []
      // Attempt every file, even if an earlier export fails.
      const attempt = async (name: string, job: () => void | Promise<void>) => {
        try {
          await job()
        } catch {
          failed.push(name)
        }
        // Space download requests; browser permission restrictions still apply.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 150))
      }
      for (const asset of ASSETS) {
        await attempt(`${asset.id}.svg`, () =>
          download(svgBlob(asset, tuning), `${asset.id}.svg`),
        )
        for (const size of asset.sizes) {
          await attempt(`${asset.id}-${size}.png`, () =>
            exportPng(asset, tuning, size),
          )
        }
      }
      await attempt("manifest-example.json", exportManifest)
      if (failed.length) {
        throw new Error(`Failed to export: ${failed.join(", ")}`)
      }
    })

  return (
    <TuningContext.Provider value={tuning}>
      <main className={css.gallery} style={BRAND_COLOR_VARS}>
        <header className={css.header}>
          <div>
            <p className={css.eyebrow}>Selection Command / Branding</p>
            <h1>App Icon</h1>
            <p>Selection × Flow — shared artwork for all languages.</p>
          </div>
          <button type="button" disabled={busy} onClick={exportAll}>
            {busy ? "Exporting…" : "Export all"}
          </button>
        </header>
        <p className={css.note}>
          PNG and SVG exports retain transparent areas. Export all downloads
          individual files; allow multiple downloads if prompted.
        </p>
        {error && (
          <p role="alert" className={css.error}>
            {error}
          </p>
        )}
        <Collapsible className={css.collapsible}>
          <h2>
            <CollapsibleTrigger className={css.collapsibleTrigger}>
              <ChevronRight
                className={css.collapsibleIcon}
                size={20}
                aria-hidden
              />
              Adjustments
            </CollapsibleTrigger>
          </h2>
          <CollapsibleContent>
            <p className={css.note}>
              Values are in each asset&apos;s viewBox units (128 grid, or 16
              grid for the micro icon). Padding is measured to the bracket
              stroke center. Previews and exports use the current values.
            </p>
            <TuningPanel tuning={tuning} onChange={setTuning} />
          </CollapsibleContent>
        </Collapsible>
        <h2>Brand assets</h2>
        <div className={css.grid}>
          {ASSETS.map((asset) => (
            <article key={asset.id} className={css.card}>
              <h3>{asset.title}</h3>
              <div
                className={css.preview}
                style={{ background: asset.background }}
              >
                <Mark asset={asset} size={144} />
              </div>
              <div className={css.actions}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () =>
                      download(svgBlob(asset, tuning), `${asset.id}.svg`),
                    )
                  }
                >
                  SVG
                </button>
                {asset.sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => exportPng(asset, tuning, size))}
                  >
                    PNG {size} × {size}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>

        <h2>Brand colors</h2>
        <div className={css.grid}>
          {Object.entries(COLORS).map(([name, color]) => (
            <div key={name} className={css.card}>
              <div className={css.swatch} style={{ background: color }} />
              <strong>{name}</strong> <code>{color}</code>
            </div>
          ))}
        </div>

        <h2>Small-size and toolbar preview</h2>
        <label className={css.toggle}>
          <input
            type="checkbox"
            checked={dark}
            onChange={(e) => setDark(e.target.checked)}
          />
          Dark background
        </label>
        <div
          className={css.toolbar}
          style={{
            background: dark ? "#35363A" : "#DFE4EB",
            color: dark ? COLORS.white : COLORS.graphite,
          }}
        >
          {[16, 32, 48, 128].map((size) => (
            <div key={size} className={css.sample}>
              <Mark
                asset={getAsset(size <= 32 ? "toolbar-icon" : "app-icon")}
                size={size}
              />
              <span>{size}px</span>
            </div>
          ))}
        </div>

        <h2>Wordmark exploration</h2>
        <p className={css.note}>
          DM Sans 600 is the proposed typeface. These previews use an installed
          font or a system fallback; wordmarks are not outlined export assets
          yet.
        </p>
        {[false, true].map((reverse) => (
          <div
            key={String(reverse)}
            className={css.wordmarks}
            style={{
              background: reverse ? COLORS.graphite : COLORS.white,
              color: reverse ? COLORS.white : COLORS.graphite,
            }}
          >
            {["Selection Command", "Selection Command Hub"].map((name) => (
              <div key={name} className={css.wordmark}>
                <Mark
                  asset={getAsset(reverse ? "mark-dark" : "mark-light")}
                  size={42}
                />
                <span>{name}</span>
              </div>
            ))}
          </div>
        ))}

        <h2>Manifest example</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(async () => exportManifest())}
        >
          Export JSON
        </button>
        <pre className={css.code}>
          {JSON.stringify(MANIFEST_EXAMPLE, null, 2)}
        </pre>
      </main>
    </TuningContext.Provider>
  )
}
