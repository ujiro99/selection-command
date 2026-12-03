"use client"

import { useState } from "react"
import {
  ASSETS,
  COLORS,
  MANIFEST_EXAMPLE,
  getAsset,
  svgOf,
  type Asset,
} from "./assets"
import css from "./gallery.module.css"

function svgBlob(asset: Asset, size?: number) {
  return new Blob([svgOf(asset, size)], { type: "image/svg+xml;charset=utf-8" })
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
async function exportPng(asset: Asset, size: number) {
  const url = URL.createObjectURL(svgBlob(asset, size))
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

function Mark({ asset, size }: { asset: Asset; size: number }) {
  // Render as an image rather than injecting SVG markup into the DOM.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`data:image/svg+xml,${encodeURIComponent(svgOf(asset, size))}`}
      width={size}
      height={size}
      alt={asset.title}
    />
  )
}

export function Gallery() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [dark, setDark] = useState(false)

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
          download(svgBlob(asset), `${asset.id}.svg`),
        )
        for (const size of asset.sizes) {
          await attempt(`${asset.id}-${size}.png`, () => exportPng(asset, size))
        }
      }
      await attempt("manifest-example.json", exportManifest)
      if (failed.length) {
        throw new Error(`Failed to export: ${failed.join(", ")}`)
      }
    })

  return (
    <main className={css.gallery}>
      <header className={css.header}>
        <div>
          <p className={css.eyebrow}>Selection Command / Branding</p>
          <h1>Rounded Compact</h1>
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
      {error && <p role="alert" className={css.error}>{error}</p>}
      <h2>Brand assets</h2>
      <div className={css.grid}>
        {ASSETS.map((asset) => (
          <article key={asset.id} className={css.card}>
            <h3>{asset.title}</h3>
            <div className={css.preview} style={{ background: asset.background }}>
              <Mark asset={asset} size={144} />
            </div>
            <div className={css.actions}>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => download(svgBlob(asset), `${asset.id}.svg`))
                }
              >
                SVG
              </button>
              {asset.sizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => exportPng(asset, size))}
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
        font or a system fallback; wordmarks are not outlined export assets yet.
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
      <pre className={css.code}>{JSON.stringify(MANIFEST_EXAMPLE, null, 2)}</pre>
    </main>
  )
}
