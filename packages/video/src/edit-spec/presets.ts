import { PresetSchema, type EditSpec, type Preset } from "./schema"

/*
 * Values read from the frames of the reference video
 * "Selection Command - Introduction 2026" (https://youtu.be/YiaoifXxwlc).
 */
const lpIntro: Preset = {
  titleCard: {
    // The reference video holds titles for ~1.1 s, which felt too short to
    // read, so they are held longer.
    duration: 1.8,
    enter: { type: "fadeThrough", color: "#ffffff", out: 0.4, in: 0.2 },
  },
  clip: {
    enter: { type: "crossfade", duration: 0.4 },
    holdEnd: 0,
  },
  endCard: {
    duration: 1.6,
    enter: { type: "fadeThrough", color: "#ffffff", out: 0.4, in: 0.8 },
  },
  camera: { move: { duration: 0.45, easing: "easeOut" } },
  click: { color: "rgba(60, 60, 60, 0.35)", radius: 22, duration: 0.3 },
}

/**
 * Named output formats, for `output: <name>` in the Markdown form.
 * Keep this in sync with docs/edit-spec.md (5.2).
 */
export const OUTPUT_FORMATS = {
  /** 16:9 1080p, the YouTube standard. */
  youtube: { width: 1920, height: 1080, fps: 30 },
  /** 4:3, for the videos on the landing page. */
  lp: { width: 1440, height: 1080, fps: 30 },
} as const satisfies Record<string, EditSpec["output"]>

export const PRESETS = {
  "lp-intro": PresetSchema.parse(lpIntro),
} satisfies Record<string, Preset>
