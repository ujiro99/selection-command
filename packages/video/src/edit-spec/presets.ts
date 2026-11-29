import { PresetSchema, type Preset } from "./schema"

/*
 * Values read from the frames of the reference video
 * "Selection Command - Introduction 2026" (https://youtu.be/YiaoifXxwlc).
 */
const lpIntro: Preset = {
  titleCard: {
    duration: 1.1,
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

export const PRESETS = {
  "lp-intro": PresetSchema.parse(lpIntro),
} satisfies Record<string, Preset>
