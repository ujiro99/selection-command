import type { PreviewManifest, PreviewVideo } from "./manifest"

/** A rendered preview and its directory relative to the gallery root. */
export type PreviewEntry = { dir: string; manifest: PreviewManifest }

export type BranchPreviews = { branch: string; entries: PreviewEntry[] }

/**
 * Group previews by branch, newest render first, and branches by their
 * newest render.
 */
export function groupByBranch(entries: PreviewEntry[]): BranchPreviews[] {
  const map = new Map<string, PreviewEntry[]>()
  for (const entry of entries) {
    const list = map.get(entry.manifest.branch) ?? []
    list.push(entry)
    map.set(entry.manifest.branch, list)
  }
  const newest = (e: PreviewEntry) => Date.parse(e.manifest.renderedAt)
  return [...map.entries()]
    .map(([branch, list]) => ({
      branch,
      entries: [...list].sort((a, b) => newest(b) - newest(a)),
    }))
    .sort((a, b) => newest(b.entries[0]) - newest(a.entries[0]))
}

/**
 * Previews to delete:
 * - every render of a branch that no longer exists (when `liveBranches` is
 *   given)
 * - every render of the branches beyond `maxBranches`, counted from the
 *   branch rendered most recently (when given). Keeps the total size of the
 *   site under the GitHub Pages limit.
 * - renders beyond `keep` per remaining branch
 */
export function selectStale(
  entries: PreviewEntry[],
  keep: number,
  {
    liveBranches,
    maxBranches,
  }: { liveBranches?: ReadonlySet<string>; maxBranches?: number } = {},
): PreviewEntry[] {
  const stale: PreviewEntry[] = []
  let kept = 0
  // Newest branch first, so the oldest ones go over maxBranches.
  for (const group of groupByBranch(entries)) {
    const live = !liveBranches || liveBranches.has(group.branch)
    if (!live || (maxBranches !== undefined && kept >= maxBranches)) {
      stale.push(...group.entries)
      continue
    }
    kept++
    stale.push(...group.entries.slice(keep))
  }
  return stale
}

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  )

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`

/** <track> of each subtitle file, the video's own language first. */
function renderTracks(dir: string, v: PreviewVideo): string {
  return (v.subtitles ?? [])
    .map(
      (s) =>
        `\n          <track kind="subtitles" srclang="${escapeHtml(s.locale)}" label="${escapeHtml(s.locale)}" src="${escapeHtml(`${dir}/${s.vtt}`)}">`,
    )
    .join("")
}

/** Links to the .srt files and the YouTube title / description. */
function renderYouTube(dir: string, v: PreviewVideo): string {
  const srt = (v.subtitles ?? [])
    .map(
      (s) =>
        `<a href="${escapeHtml(`${dir}/${s.srt}`)}" download>${escapeHtml(s.locale)}.srt</a>`,
    )
    .join(" ")
  const texts = (v.youtube ?? [])
    .map(
      (y) => `
          <h4>${escapeHtml(y.locale)}</h4>
          <p class="yt-title">${escapeHtml(y.title)}</p>
          <pre>${escapeHtml(y.description)}</pre>`,
    )
    .join("")
  if (!srt && !texts) return ""
  return `
        <details class="youtube">
          <summary>YouTube${srt ? ` · Subtitles: ${srt}` : ""}</summary>${texts}
        </details>`
}

function renderEntry(entry: PreviewEntry, isLatest: boolean): string {
  const m = entry.manifest
  const short = m.commit.slice(0, 7)
  const commitLink = m.repository
    ? `<a href="https://github.com/${escapeHtml(m.repository)}/commit/${escapeHtml(m.commit)}"><code>${escapeHtml(short)}</code></a>`
    : `<code>${escapeHtml(short)}</code>`
  const runLink = m.runUrl
    ? ` · <a href="${escapeHtml(m.runUrl)}">CI run</a>`
    : ""
  const videos = m.videos
    .map((v) => {
      const src = `${entry.dir}/${v.file}`
      return `
      <figure class="video">
        <video controls playsinline preload="none" poster="${escapeHtml(`${entry.dir}/${v.poster}`)}" width="${v.width}" height="${v.height}">
          <source src="${escapeHtml(src)}" type="video/mp4">${renderTracks(entry.dir, v)}
        </video>
        <figcaption>
          <strong>${escapeHtml(v.id)}</strong>
          <span>${v.width}×${v.height} · ${v.durationInSeconds.toFixed(1)}s · ${formatSize(v.sizeInBytes)}</span>
          <a href="${escapeHtml(src)}" download>Download</a>
        </figcaption>${renderYouTube(entry.dir, v)}
      </figure>`
    })
    .join("")
  const meta = `
      <p class="meta">${commitLink} ${escapeHtml(m.message)}<br>
        <time datetime="${escapeHtml(m.renderedAt)}">${escapeHtml(m.renderedAt.replace("T", " ").replace(/\.\d+Z$/, " UTC"))}</time>${runLink}</p>`
  const body = `${meta}<div class="grid">${videos}</div>`
  return isLatest
    ? body
    : `<details><summary><code>${escapeHtml(short)}</code> ${escapeHtml(m.message)}</summary>${body}</details>`
}

/** Static HTML page listing every preview, grouped by branch. */
export function renderGalleryHtml(entries: PreviewEntry[]): string {
  const groups = groupByBranch(entries)
  const sections = groups
    .map((g) => {
      const repo = g.entries[0].manifest.repository
      const branchLink = repo
        ? `<a href="https://github.com/${escapeHtml(repo)}/tree/${escapeHtml(g.branch.split("/").map(encodeURIComponent).join("/"))}">${escapeHtml(g.branch)}</a>`
        : escapeHtml(g.branch)
      const [latest, ...older] = g.entries
      const olderHtml = older.length
        ? `<div class="older"><h3>Older renders</h3>${older.map((e) => renderEntry(e, false)).join("")}</div>`
        : ""
      return `
  <section>
    <h2>${branchLink}</h2>
    ${renderEntry(latest, true)}
    ${olderHtml}
  </section>`
    })
    .join("")

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Video previews</title>
<style>
  :root { color-scheme: light dark; --bg: #f8fafc; --card: #fff; --text: #0f172a; --muted: #64748b; --border: #e2e8f0; --link: #2563eb; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0b1120; --card: #111827; --text: #e2e8f0; --muted: #94a3b8; --border: #1f2937; --link: #60a5fa; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 16px 64px; background: var(--bg); color: var(--text); font: 15px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1200px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 0 0 4px; word-break: break-all; }
  h3 { font-size: 14px; color: var(--muted); margin: 16px 0 4px; }
  a { color: var(--link); }
  .lead { color: var(--muted); margin: 0 0 24px; }
  section { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin-bottom: 20px; }
  .meta { color: var(--muted); margin: 0 0 12px; font-size: 14px; }
  .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); }
  .video { margin: 0; }
  video { width: 100%; height: auto; border-radius: 8px; border: 1px solid var(--border); background: #000; }
  figcaption { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; font-size: 13px; color: var(--muted); }
  figcaption strong { color: var(--text); }
  details { border-top: 1px solid var(--border); padding: 8px 0; }
  summary { cursor: pointer; color: var(--muted); font-size: 14px; }
  .empty { color: var(--muted); }
  .youtube { font-size: 13px; }
  .youtube h4 { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
  .yt-title { margin: 0; font-weight: 600; }
  .youtube pre { margin: 4px 0 0; white-space: pre-wrap; font: inherit; color: var(--muted); }
</style>
</head>
<body>
<main>
  <h1>Video previews</h1>
  <p class="lead">Rendered by CI from packages/video on each push. Newest branches first.</p>
  ${sections || '<p class="empty">No previews yet.</p>'}
</main>
</body>
</html>
`
}
