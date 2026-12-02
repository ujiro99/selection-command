import type { z } from "zod"
import {
  DEFAULT_LOCALE,
  LOCALES,
  TRANSLATED_LOCALES,
  isLocale,
  type TranslatedLocale,
} from "../i18n/locales"
import { OUTPUT_FORMATS } from "./presets"
import {
  EditSpecSchema,
  type EditSpec,
  type Shot,
  type Transition,
} from "./schema"

/*
 * Converts the Markdown form of an EditSpec (docs/edit-spec.md, 5.) to the
 * JSON form. Lines that don't follow the format are notes and are ignored.
 */

/** "youtube" or "lp", for error messages. */
const OUTPUT_NAMES = Object.keys(OUTPUT_FORMATS)
  .map((name) => `"${name}"`)
  .join(" or ")

/** A format error, with the 1-based line number. */
export type MarkdownError = { line: number; message: string }

export class EditSpecMarkdownError extends Error {
  constructor(readonly errors: MarkdownError[]) {
    super(errors.map((e) => `line ${e.line}: ${e.message}`).join("\n"))
    this.name = "EditSpecMarkdownError"
  }
}

/** The spec as written, before validation by the schema. */
type Draft = z.input<typeof EditSpecSchema>
type DraftItem = Draft["timeline"][number]
type DraftClip = Extract<DraftItem, { type: "clip" }>
type DraftCaption = NonNullable<DraftClip["captions"]>[number]

/** Item of the current `##` section and where it came from. */
type Section = {
  /** Title card, scene or end card of the heading. */
  head: DraftItem
  /** Clips added with `- clip:`, in order. */
  clips: DraftClip[]
  /** Waiting for the paragraph right after the heading. */
  wantsParagraph: boolean
}

const TIME = String.raw`(\d+:\d+(?:\.\d+)?|\d+(?:\.\d+)?)`
const NUM = String.raw`(\d+(?:\.\d+)?)`
const DASH = String.raw`\s*[–-]\s*`
const COMMA = String.raw`\s*,\s*`

/** `- ja: ...`: a translation (see docs/edit-spec.md, 5.3). */
const TRANSLATION = /^-\s+([a-z]{2}):\s*(.*)$/

/** The language of a `- xx:` line, or an error for unknown ones. */
function translatedLocale(code: string): TranslatedLocale {
  if (code === DEFAULT_LOCALE) {
    throw new Error(
      `the text without a language is "${DEFAULT_LOCALE}"; give only the other languages (${TRANSLATED_LOCALES.join(", ")})`,
    )
  }
  if (!(TRANSLATED_LOCALES as readonly string[]).includes(code)) {
    throw new Error(
      `unknown language "${code}" (use ${TRANSLATED_LOCALES.join(", ")})`,
    )
  }
  return code as TranslatedLocale
}

/** `m:ss.s` or seconds. */
export function parseTime(text: string): number {
  const m = text.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/)
  if (!m) throw new Error(`invalid time "${text}"`)
  const minutes = m[1] ? Number(m[1]) : 0
  return round(minutes * 60 + Number(m[2]))
}

/** Avoid 0.1 + 0.2 style noise in the JSON. */
function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

type Output = Draft["output"]

/** A format name (youtube, lp) or 1920x1080@30. */
function parseOutput(key: string, value: string): Output {
  const name = value.trim()
  if (Object.hasOwn(OUTPUT_FORMATS, name)) {
    return { ...OUTPUT_FORMATS[name as keyof typeof OUTPUT_FORMATS] }
  }
  const o = name.match(/^(\d+)x(\d+)@(\d+(?:\.\d+)?)$/)
  if (!o) {
    throw new Error(`${key} must be ${OUTPUT_NAMES} or like 1920x1080@30`)
  }
  return { width: Number(o[1]), height: Number(o[2]), fps: Number(o[3]) }
}

function parseFrontMatter(
  lines: string[],
  draft: Draft,
  youtubeOutput: { value?: Output },
) {
  for (const line of lines) {
    const m = line.match(/^(\w+)\s*:\s*(.*)$/)
    if (!m) continue
    const [, key, value] = m
    switch (key) {
      case "preset":
        draft.preset = value.trim() as Draft["preset"]
        break
      case "output":
        draft.output = { ...draft.output, ...parseOutput(key, value) }
        break
      case "youtubeOutput":
        youtubeOutput.value = parseOutput(key, value)
        break
      case "background":
        draft.output = { ...draft.output, background: value.trim() }
        break
      case "poster":
        draft.poster = parseTime(value)
        break
      case "captions": {
        const v = value.trim()
        if (v !== "show" && v !== "hide") {
          throw new Error(`captions must be "show" or "hide"`)
        }
        draft.captions = v
        break
      }
      default:
        throw new Error(`unknown setting "${key}"`)
    }
  }
}

function parseTransition(text: string): Transition {
  const parts = text.trim().split(/\s+/)
  const [type, ...args] = parts
  const nums = args.map(Number)
  if (type === "cut" && args.length === 0) return { type: "cut" }
  if (type === "crossfade" && args.length === 1 && !isNaN(nums[0])) {
    return { type: "crossfade", duration: nums[0] }
  }
  if (
    type === "fadeThrough" &&
    (args.length === 2 || args.length === 3) &&
    !isNaN(nums[0]) &&
    !isNaN(nums[1])
  ) {
    return {
      type: "fadeThrough",
      out: nums[0],
      in: nums[1],
      ...(args[2] ? { color: args[2] } : {}),
    }
  }
  throw new Error(
    `enter must be "cut", "crossfade <s>" or "fadeThrough <out> <in> [color]"`,
  )
}

/** Camera column: `zoom 2 @ x, y`, `region x, y, w, h` or `full`. */
function parseFraming(text: string): Omit<Shot, "t" | "move"> {
  const t = text.trim()
  if (t === "full") return { full: true }
  const zoom = t.match(
    new RegExp(String.raw`^zoom\s+${NUM}\s*@\s*${NUM}${COMMA}${NUM}$`),
  )
  if (zoom) {
    return {
      zoom: Number(zoom[1]),
      center: [Number(zoom[2]), Number(zoom[3])],
    }
  }
  const region = t.match(
    new RegExp(
      String.raw`^region\s+${NUM}${COMMA}${NUM}${COMMA}${NUM}${COMMA}${NUM}$`,
    ),
  )
  if (region) {
    return {
      region: [
        Number(region[1]),
        Number(region[2]),
        Number(region[3]),
        Number(region[4]),
      ],
    }
  }
  throw new Error(
    `camera must be "zoom <n> @ <x>, <y>", "region <x>, <y>, <w>, <h>" or "full"`,
  )
}

/** Move column: empty, `cut`, or `<s>s [easing] [pause]`. */
function parseMove(text: string): Shot["move"] {
  const t = text.trim()
  if (t === "") return undefined
  if (t === "cut") return "cut"
  const m = t.match(/^(\d+(?:\.\d+)?)s(?:\s+(?!pause$)(\w+))?(\s+pause)?$/)
  if (!m) {
    throw new Error(
      `move must be empty, "cut" or "<seconds>s [easing] [pause]"`,
    )
  }
  const easing = m[2] as "linear" | "easeIn" | "easeOut" | "easeInOut"
  if (
    easing &&
    !["linear", "easeIn", "easeOut", "easeInOut"].includes(easing)
  ) {
    throw new Error(`unknown easing "${easing}"`)
  }
  return {
    duration: Number(m[1]),
    ...(easing ? { easing } : {}),
    ...(m[3] ? { pause: true } : {}),
  }
}

/** Quotes around a caption's text are optional. */
function unquote(text: string): string {
  return text.trim().replace(/^"(.*)"$/, "$1")
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim())
}

const CAMERA_HEADERS = {
  t: ["t"],
  camera: ["カメラ", "camera"],
  move: ["動き", "move"],
}

/** Column index of each camera table column, or null if not a camera table. */
function cameraColumns(cells: string[]) {
  const find = (names: string[]) =>
    cells.findIndex((c) => names.includes(c.toLowerCase()))
  const t = find(CAMERA_HEADERS.t)
  const camera = find(CAMERA_HEADERS.camera)
  const move = find(CAMERA_HEADERS.move)
  return t >= 0 && camera >= 0 ? { t, camera, move } : null
}

/** `## YouTube`: the section of the YouTube title and description. */
const YOUTUBE_HEADING = "YouTube"

/** `- title: ...` in the YouTube section. */
const YOUTUBE_TITLE = /^-\s+title:\s*(.*)$/

/**
 * Parse the lines of the `## YouTube` section (without the heading). Each
 * `### <locale>` has a `- title:` line; the rest of its text, as written,
 * is the description. Text before the first `###` is a note.
 * `firstLine` is the 1-based line number of lines[0].
 */
function parseYouTubeSection(
  lines: string[],
  firstLine: number,
  fail: (line: number, e: unknown) => void,
): Draft["youtube"] {
  type Entry = { line: number; title?: string; body: string[] }
  const entries = new Map<string, Entry>()
  let current: Entry | null = null
  for (const [n, line] of lines.entries()) {
    const lineNo = firstLine + n
    const h3 = line.trim().match(/^###\s+(.+)$/)
    if (h3) {
      const locale = h3[1].trim()
      current = null
      if (!isLocale(locale)) {
        fail(
          lineNo,
          new Error(
            `unknown language "${locale}" (use ### ${LOCALES.join(", ### ")})`,
          ),
        )
        continue
      }
      if (entries.has(locale)) {
        fail(lineNo, new Error(`### ${locale} is written twice`))
        continue
      }
      current = { line: lineNo, body: [] }
      entries.set(locale, current)
      continue
    }
    if (!current) continue // a note
    const title = line.trim().match(YOUTUBE_TITLE)
    if (title && current.title === undefined) {
      current.title = title[1].trim()
      continue
    }
    current.body.push(line)
  }

  const texts = new Map<string, { title: string; description: string }>()
  for (const [locale, entry] of entries) {
    if (!entry.title) {
      fail(entry.line, new Error(`### ${locale} needs a "- title: ..." line`))
      continue
    }
    // Keep the description as written, without blank lines around it.
    const body = [...entry.body]
    while (body.length && body[0].trim() === "") body.shift()
    while (body.length && body.at(-1)!.trim() === "") body.pop()
    texts.set(locale, {
      title: entry.title,
      description: body.map((l) => l.trimEnd()).join("\n"),
    })
  }
  if (entries.size === 0) {
    fail(
      firstLine - 1,
      new Error(`## ${YOUTUBE_HEADING} needs a ### en section`),
    )
    return undefined
  }
  const english = texts.get(DEFAULT_LOCALE)
  if (!english) {
    if (!entries.has(DEFAULT_LOCALE)) {
      fail(
        firstLine - 1,
        new Error(
          `## ${YOUTUBE_HEADING} needs a ### ${DEFAULT_LOCALE} section`,
        ),
      )
    }
    return undefined
  }
  const translations: NonNullable<Draft["youtube"]>["translations"] = {}
  for (const locale of TRANSLATED_LOCALES) {
    const text = texts.get(locale)
    if (text) translations[locale] = text
  }
  return {
    ...english,
    ...(Object.keys(translations).length ? { translations } : {}),
  }
}

/**
 * Parse the Markdown form. Throws EditSpecMarkdownError with line numbers
 * for format errors and for values the schema rejects.
 */
export function parseEditSpecMarkdown(markdown: string): EditSpec {
  const lines = markdown.split(/\r?\n/)
  const errors: MarkdownError[] = []
  const draft: Draft = {
    version: 1,
    output: undefined as unknown as Draft["output"],
    timeline: [],
  }
  /** Line of each timeline item, to point schema errors at it. */
  const itemLines: number[] = []
  /** Line of the `## YouTube` heading, to point schema errors at it. */
  let youtubeLine = 0
  /** `youtubeOutput` of the front matter, for the `## YouTube` section. */
  const youtubeOutput: { value?: Output; line?: number } = {}
  let section: Section | null = null
  /** The caption that an indented `- xx:` line translates. */
  let lastCaption: DraftCaption | null = null
  let i = 0

  const fail = (line: number, e: unknown) =>
    errors.push({ line, message: (e as Error).message })

  // Front matter.
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, n) => n > 0 && l.trim() === "---")
    if (end < 0) {
      fail(1, new Error("front matter is not closed with ---"))
      throw new EditSpecMarkdownError(errors)
    }
    for (let n = 1; n < end; n++) {
      try {
        const before = youtubeOutput.value
        parseFrontMatter([lines[n]], draft, youtubeOutput)
        if (youtubeOutput.value !== before) youtubeOutput.line = n + 1
      } catch (e) {
        fail(n + 1, e)
      }
    }
    i = end + 1
  }

  const currentClip = (line: number): DraftClip | null => {
    const clip = section?.clips.at(-1)
    if (!clip) {
      fail(line, new Error("needs a `- clip:` line before it in this section"))
      return null
    }
    return clip
  }

  const addItem = (item: DraftItem, line: number) => {
    draft.timeline.push(item)
    itemLines.push(line)
  }

  for (; i < lines.length; i++) {
    const lineNo = i + 1
    const line = lines[i]
    const trimmed = line.trim()

    // Headings.
    const h2 = trimmed.match(/^##\s+(.+)$/)
    if (h2) {
      lastCaption = null
      const text = h2[1].trim()
      if (text === YOUTUBE_HEADING) {
        // The section ends at the next `#` / `##` heading.
        let end = i + 1
        while (end < lines.length && !/^#{1,2}\s/.test(lines[end].trim())) {
          end++
        }
        if (youtubeLine) {
          fail(lineNo, new Error(`## ${YOUTUBE_HEADING} is written twice`))
        } else {
          youtubeLine = lineNo
          draft.youtube = parseYouTubeSection(
            lines.slice(i + 1, end),
            lineNo + 1,
            fail,
          )
        }
        section = null
        i = end - 1
        continue
      }
      let head: DraftItem
      const scene = text.match(/^scene:\s*(\S+)$/)
      const numbered = text.match(/^(\d+)\.\s+(.+)$/)
      if (scene) {
        head = { type: "scene", id: scene[1] }
      } else if (text === "End") {
        head = { type: "endCard" }
      } else if (numbered) {
        head = {
          type: "titleCard",
          index: Number(numbered[1]),
          title: numbered[2],
        }
      } else {
        head = { type: "titleCard", title: text }
      }
      addItem(head, lineNo)
      section = { head, clips: [], wantsParagraph: head.type !== "scene" }
      continue
    }
    if (/^#\s/.test(trimmed)) {
      section = null
      continue
    }
    if (!section) {
      // Items before any `##` heading would be dropped silently.
      if (
        /^-\s+(clip|speed|hold|click|caption|enter):/.test(trimmed) ||
        TRANSLATION.test(trimmed)
      ) {
        fail(lineNo, new Error("needs a `##` heading before it"))
      }
      continue
    }

    // The paragraph right after a heading: subtitle / tagline.
    if (section.wantsParagraph) {
      if (trimmed === "") continue
      if (!/^[-|]/.test(trimmed)) {
        const paragraph: string[] = []
        // Ends at a blank line, or at a list item / table / heading that
        // follows the paragraph without a blank line.
        while (
          i < lines.length &&
          lines[i].trim() !== "" &&
          (i === lineNo - 1 || !/^[-|#]/.test(lines[i].trim()))
        ) {
          paragraph.push(lines[i].trim())
          i++
        }
        i-- // the loop's i++ moves to the blank line
        const text = paragraph.join("\n")
        if (section.head.type === "titleCard") section.head.subtitle = text
        if (section.head.type === "endCard") section.head.tagline = text
      }
      section.wantsParagraph = false
      if (!/^[-|]/.test(trimmed)) continue
    }

    // Translations. Indented under `- caption:`: of that caption.
    const translation = trimmed.match(TRANSLATION)
    if (translation && /^\s/.test(line)) {
      try {
        const locale = translatedLocale(translation[1])
        if (!lastCaption) {
          throw new Error("an indented translation needs a `- caption:` above")
        }
        if (!translation[2].trim()) throw new Error("the translation is empty")
        lastCaption.translations ??= {}
        lastCaption.translations[locale] = unquote(translation[2])
      } catch (e) {
        fail(lineNo, e)
      }
      continue
    }
    lastCaption = null
    // Not indented: of the heading. The first line is the title (title
    // card) or the tagline's first line; indented lines below continue it.
    if (translation) {
      const rest: string[] = []
      while (
        i + 1 < lines.length &&
        /^\s+\S/.test(lines[i + 1]) &&
        !/^-/.test(lines[i + 1].trim())
      ) {
        rest.push(lines[++i].trim())
      }
      try {
        const locale = translatedLocale(translation[1])
        const first = translation[2].trim()
        const head = section.head
        switch (head.type) {
          case "titleCard":
            if (!first) throw new Error("the translated title is empty")
            head.translations ??= {}
            head.translations[locale] = {
              title: first,
              ...(rest.length ? { subtitle: rest.join("\n") } : {}),
            }
            break
          case "endCard": {
            const tagline = [first, ...rest].filter(Boolean).join("\n")
            if (!tagline) throw new Error("the translated tagline is empty")
            head.translations ??= {}
            head.translations[locale] = { tagline }
            break
          }
          default:
            throw new Error("a scene has no text to translate")
        }
      } catch (e) {
        fail(lineNo, e)
      }
      continue
    }

    // List items.
    const item = trimmed.match(
      /^-\s+(clip|speed|hold|click|caption|enter):\s*(.*)$/,
    )
    if (item) {
      const [, key, value] = item
      try {
        switch (key) {
          case "clip": {
            const m = value.match(
              new RegExp(String.raw`^(.+?)\s+${TIME}${DASH}${TIME}$`),
            )
            if (!m) throw new Error(`clip must be "<path> <in>–<out>"`)
            const clip: DraftClip = {
              type: "clip",
              src: m[1],
              in: parseTime(m[2]),
              out: parseTime(m[3]),
            }
            section.clips.push(clip)
            addItem(clip, lineNo)
            break
          }
          case "speed": {
            const clip = currentClip(lineNo)
            const m = value.match(
              new RegExp(String.raw`^${TIME}${DASH}${TIME}\s+x${NUM}$`),
            )
            if (!m) throw new Error(`speed must be "<from>–<to> x<rate>"`)
            if (clip) {
              clip.speed ??= []
              clip.speed.push({
                from: parseTime(m[1]),
                to: parseTime(m[2]),
                rate: Number(m[3]),
              })
            }
            break
          }
          case "hold": {
            const clip = currentClip(lineNo)
            if (!/^\d+(\.\d+)?$/.test(value.trim())) {
              throw new Error(`hold must be seconds`)
            }
            if (clip) clip.holdEnd = Number(value)
            break
          }
          case "click": {
            const clip = currentClip(lineNo)
            const m = value.match(
              new RegExp(String.raw`^${TIME}\s*@\s*${NUM}${COMMA}${NUM}$`),
            )
            if (!m) throw new Error(`click must be "<t> @ <x>, <y>"`)
            if (clip) {
              clip.clicks ??= []
              clip.clicks.push({
                t: parseTime(m[1]),
                at: [Number(m[2]), Number(m[3])],
              })
            }
            break
          }
          case "caption": {
            const clip = currentClip(lineNo)
            const m = value.match(
              new RegExp(String.raw`^${TIME}${DASH}${TIME}\s+(.+)$`),
            )
            if (!m) throw new Error(`caption must be "<from>–<to> <text>"`)
            if (clip) {
              const caption: DraftCaption = {
                from: parseTime(m[1]),
                to: parseTime(m[2]),
                text: unquote(m[3]),
              }
              clip.captions ??= []
              clip.captions.push(caption)
              lastCaption = caption
            }
            break
          }
          case "enter": {
            // Before any clip: the heading's item. After one: that clip.
            const target = section.clips.at(-1) ?? section.head
            target.enter = parseTransition(value)
            break
          }
        }
      } catch (e) {
        fail(lineNo, e)
      }
      continue
    }

    // Camera table.
    if (trimmed.startsWith("|")) {
      const columns = cameraColumns(splitRow(trimmed))
      if (!columns) continue // another table: notes
      const clip = currentClip(lineNo)
      // Skip the separator row (|---|---|) if there is one.
      if (
        /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(lines[i + 1]?.trim() ?? "")
      ) {
        i++
      }
      for (i++; i < lines.length && lines[i].trim().startsWith("|"); i++) {
        const cells = splitRow(lines[i])
        try {
          const shot = {
            t: parseTime(cells[columns.t] ?? ""),
            ...parseFraming(cells[columns.camera] ?? ""),
          } as Shot
          const move =
            columns.move >= 0 ? parseMove(cells[columns.move] ?? "") : undefined
          if (move !== undefined) shot.move = move
          if (clip) {
            clip.camera ??= []
            clip.camera.push(shot)
          }
        } catch (e) {
          fail(i + 1, e)
        }
      }
      i--
      continue
    }
  }

  if (youtubeOutput.value) {
    if (draft.youtube) {
      // The background is the video's, unless set otherwise.
      draft.youtube.output = {
        ...youtubeOutput.value,
        ...(draft.output?.background
          ? { background: draft.output.background }
          : {}),
      }
    } else if (!youtubeLine) {
      fail(
        youtubeOutput.line ?? 1,
        new Error(`youtubeOutput needs a ## ${YOUTUBE_HEADING} section`),
      )
    }
  }
  if (!draft.output) {
    fail(1, new Error("output is missing (front matter: output: youtube)"))
  }
  if (draft.timeline.length === 0) {
    fail(1, new Error("no items (## headings or - clip: lines)"))
  }
  if (errors.length) throw new EditSpecMarkdownError(errors)

  const parsed = EditSpecSchema.safeParse(draft)
  if (!parsed.success) {
    throw new EditSpecMarkdownError(
      parsed.error.issues.map((issue) => {
        const [key, index, ...rest] = issue.path
        const line =
          key === "timeline" && typeof index === "number"
            ? itemLines[index]
            : key === "youtube"
              ? youtubeLine
              : 1
        const sub = key === "youtube" ? issue.path.slice(1) : rest
        const where = sub.length ? `${sub.join(".")}: ` : ""
        return { line, message: `${where}${issue.message}` }
      }),
    )
  }
  return parsed.data
}
