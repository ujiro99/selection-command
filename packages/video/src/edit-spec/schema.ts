import { z } from "zod"
import { LOCALES, TRANSLATED_LOCALES } from "../i18n/locales"

/*
 * EditSpec: instructions for editing screen recordings (title cards,
 * transitions, camera shots, click highlights).
 * See packages/video/docs/edit-spec.md for the specification.
 *
 * This file is the source of truth. schema/edit-spec.schema.json is
 * generated from it with `yarn schema:build`.
 */

/** Seconds. */
const Seconds = z.number().nonnegative()

/** Position relative to the recording: 0 = left / top, 1 = right / bottom. */
const Ratio = z.number().min(0).max(1)

export const EasingSchema = z
  .enum(["linear", "easeIn", "easeOut", "easeInOut"])
  .describe("Easing of a camera move.")

export const TransitionSchema = z
  .discriminatedUnion("type", [
    z.strictObject({ type: z.literal("cut") }),
    z.strictObject({
      type: z.literal("crossfade"),
      duration: Seconds.describe("Overlap of the two items."),
    }),
    z.strictObject({
      type: z.literal("fadeThrough"),
      color: z.string().optional().describe('Default "#ffffff".'),
      out: Seconds.describe("Fade-out of the previous item to the color."),
      in: Seconds.describe("Fade-in of this item from the color."),
    }),
  ])
  .describe("How an item comes in after the previous one.")

export const SpeedSegmentSchema = z
  .strictObject({
    from: Seconds.describe("Start, seconds in the recording."),
    to: Seconds.describe("End, seconds in the recording."),
    rate: z.number().positive().describe("2 = twice as fast."),
  })
  .refine((s) => s.from < s.to, { message: "from must be before to" })
  .describe("Playback speed of a part of the recording.")

const MoveSchema = z
  .union([
    z.literal("cut"),
    z.strictObject({
      duration: Seconds,
      easing: EasingSchema.optional(),
      pause: z
        .boolean()
        .optional()
        .describe(
          "Pause the recording during the move. The clip gets longer by the move's duration.",
        ),
    }),
  ])
  .describe("Move from the previous shot. Omit for the preset's move.")

const shotBase = {
  t: Seconds.describe("Start of the move, seconds in the recording."),
  move: MoveSchema.optional(),
}

export const ShotSchema = z
  .union([
    z.strictObject({
      ...shotBase,
      region: z
        .tuple([Ratio, Ratio, Ratio, Ratio])
        .describe("Area to show: [x, y, w, h]. Widened to the output aspect."),
    }),
    z.strictObject({
      ...shotBase,
      zoom: z.number().min(1).describe("1 = the whole recording fits."),
      center: z.tuple([Ratio, Ratio]).describe("Center of the view: [x, y]."),
    }),
    z.strictObject({
      ...shotBase,
      full: z.literal(true).describe("Show the whole recording."),
    }),
  ])
  .describe(
    "Camera framing from `t`. Give one of region, zoom + center, or full.",
  )

export const ClickSchema = z
  .strictObject({
    t: Seconds.describe("Seconds in the recording."),
    at: z.tuple([Ratio, Ratio]).describe("Clicked position: [x, y]."),
  })
  .describe("Click highlight ring.")

/**
 * Translations of an item's text, keyed by language. The text outside
 * `translations` is English; the spec's `locale` chooses what is shown.
 */
function translations<T extends z.ZodType>(value: T) {
  return z
    .strictObject(
      Object.fromEntries(
        TRANSLATED_LOCALES.map((locale) => [locale, value.optional()]),
      ) as Record<(typeof TRANSLATED_LOCALES)[number], z.ZodOptional<T>>,
    )
    .optional()
    .describe(
      "Text in other languages, shown when `locale` is that language. Missing ones fall back to English with a warning.",
    )
}

export const CaptionSchema = z
  .strictObject({
    from: Seconds.describe("Start, seconds in the recording."),
    to: Seconds.describe(
      "End, seconds in the recording. At `out` or later: until the clip ends.",
    ),
    text: z.string().min(1),
    translations: translations(z.string().min(1)),
  })
  .refine((c) => c.from < c.to, { message: "from must be before to" })
  .describe("Caption at the bottom of the screen, not moved by the camera.")

export const TitleCardSchema = z
  .strictObject({
    type: z.literal("titleCard"),
    index: z.number().int().positive().optional().describe('1 -> "1. Title"'),
    title: z.string(),
    subtitle: z.string().optional().describe('Use "\\n" for a line break.'),
    translations: translations(
      z.strictObject({ title: z.string(), subtitle: z.string().optional() }),
    ),
    duration: Seconds.optional().describe("Still time without transitions."),
    enter: TransitionSchema.optional(),
  })
  .describe("Chapter title card.")

export const ClipSchema = z
  .strictObject({
    type: z.literal("clip"),
    src: z
      .string()
      .describe('Relative to packages/video/public, e.g. "recordings/a.mov".'),
    in: Seconds.describe("Start, seconds in the recording."),
    out: Seconds.describe("End, seconds in the recording."),
    speed: z.array(SpeedSegmentSchema).optional(),
    camera: z.array(ShotSchema).optional(),
    clicks: z.array(ClickSchema).optional(),
    captions: z.array(CaptionSchema).optional(),
    holdEnd: Seconds.optional().describe(
      "Freeze the last frame for N seconds.",
    ),
    enter: TransitionSchema.optional(),
  })
  .refine((c) => c.in < c.out, { message: "in must be before out" })
  .describe("A screen recording.")

export const SceneSchema = z
  .strictObject({
    type: z.literal("scene"),
    id: z.string().describe("A scene of the package, by its id."),
    props: z.record(z.string(), z.unknown()).optional(),
    duration: Seconds.optional().describe("Defaults to the scene's length."),
    enter: TransitionSchema.optional(),
  })
  .describe("A scene made in code.")

export const EndCardSchema = z
  .strictObject({
    type: z.literal("endCard"),
    tagline: z.string().optional(),
    translations: translations(z.strictObject({ tagline: z.string() })),
    duration: Seconds.optional().describe("Still time without transitions."),
    enter: TransitionSchema.optional(),
  })
  .describe("Closing card with the logo and tagline.")

export const TimelineItemSchema = z.discriminatedUnion("type", [
  TitleCardSchema,
  ClipSchema,
  SceneSchema,
  EndCardSchema,
])

export const PresetSchema = z.strictObject({
  titleCard: z.strictObject({ duration: Seconds, enter: TransitionSchema }),
  clip: z.strictObject({ enter: TransitionSchema, holdEnd: Seconds }),
  endCard: z.strictObject({ duration: Seconds, enter: TransitionSchema }),
  camera: z.strictObject({
    move: z.strictObject({ duration: Seconds, easing: EasingSchema }),
  }),
  click: z.strictObject({
    color: z.string(),
    radius: z.number().positive().describe("Pixels in the output."),
    duration: Seconds,
  }),
})

/** Same shape as a preset, every value optional. */
export const PresetOverridesSchema = z
  .strictObject({
    titleCard: PresetSchema.shape.titleCard.partial().optional(),
    clip: PresetSchema.shape.clip.partial().optional(),
    endCard: PresetSchema.shape.endCard.partial().optional(),
    camera: PresetSchema.shape.camera.partial().optional(),
    click: PresetSchema.shape.click.partial().optional(),
  })
  .describe("Overrides of the preset values.")

export const PRESET_NAMES = ["lp-intro"] as const

export const OutputSchema = z.strictObject({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  background: z.string().optional().describe('Default "#ffffff".'),
})

/** YouTube rejects `<` and `>` in titles and descriptions. */
const YouTubeText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !/[<>]/.test(s), { message: "< and > are not allowed" })

const YouTubeTitle = YouTubeText(100).min(1)
const YouTubeDescription = YouTubeText(5000)

export const YouTubeSchema = z
  .strictObject({
    output: OutputSchema.optional().describe(
      "Size and fps of the YouTube video. Default: the spec's `output`.",
    ),
    title: YouTubeTitle.describe("Video title, at most 100 characters."),
    description: YouTubeDescription.describe(
      "Video description. `{{chapters}}` is replaced with the chapter list made from the title cards; the result must be at most 5000 bytes (UTF-8).",
    ),
    translations: translations(
      z.strictObject({
        title: YouTubeTitle,
        description: YouTubeDescription,
      }),
    ),
  })
  .describe(
    "The YouTube edition (`yarn export`): an English video without captions, with subtitles, and the title and description by language.",
  )

export const EditSpecSchema = z
  .strictObject({
    $schema: z.string().optional().describe("Path to this JSON Schema."),
    version: z.literal(1),
    preset: z.enum(PRESET_NAMES).optional(),
    locale: z
      .enum(LOCALES)
      .optional()
      .describe(
        'Language of the titles, captions and tagline. Default "en". Others come from `translations`.',
      ),
    output: OutputSchema,
    defaults: PresetOverridesSchema.optional(),
    captions: z
      .enum(["show", "hide"])
      .optional()
      .describe(
        'Draw the captions on the video ("show", default) or not ("hide"). The YouTube edition hides them and makes subtitles of them.',
      ),
    youtube: YouTubeSchema.optional(),
    poster: z
      .number()
      .nonnegative()
      .optional()
      .describe(
        "Time (s) in the output video of the frame used as the poster image of the preview. Default: 70% of the video.",
      ),
    timeline: z.array(TimelineItemSchema).min(1),
  })
  .describe("EditSpec: editing instructions for screen recordings.")

export type EditSpec = z.infer<typeof EditSpecSchema>
export type TimelineItem = z.infer<typeof TimelineItemSchema>
export type Transition = z.infer<typeof TransitionSchema>
export type Shot = z.infer<typeof ShotSchema>
export type Click = z.infer<typeof ClickSchema>
export type Caption = z.infer<typeof CaptionSchema>
export type SpeedSegment = z.infer<typeof SpeedSegmentSchema>
export type Easing = z.infer<typeof EasingSchema>
export type Preset = z.infer<typeof PresetSchema>
export type YouTube = z.infer<typeof YouTubeSchema>
