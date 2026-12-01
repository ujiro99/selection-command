import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { buildJsonSchema } from "../jsonSchema"
import { parseEditSpecMarkdown } from "../markdown"
import { PRESETS } from "../presets"
import { EditSpecSchema, ShotSchema } from "../schema"

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8")

const minimal = {
  version: 1,
  output: { width: 1440, height: 1080, fps: 30 },
  timeline: [{ type: "titleCard", title: "Search" }],
}

describe("EditSpecSchema", () => {
  it("accepts the spec converted from specs/introduction-2026.md", () => {
    const spec = parseEditSpecMarkdown(
      read("../../../specs/introduction-2026.md"),
    )
    expect(EditSpecSchema.safeParse(spec).success).toBe(true)
  })

  it("accepts a minimal spec", () => {
    expect(EditSpecSchema.safeParse(minimal).success).toBe(true)
  })

  it("rejects unknown keys", () => {
    const spec = { ...minimal, extra: true }
    expect(EditSpecSchema.safeParse(spec).success).toBe(false)
  })

  it("rejects an empty timeline", () => {
    expect(EditSpecSchema.safeParse({ ...minimal, timeline: [] }).success).toBe(
      false,
    )
  })

  it("rejects a clip whose in is not before out", () => {
    const spec = {
      ...minimal,
      timeline: [{ type: "clip", src: "a.mov", in: 5, out: 5 }],
    }
    expect(EditSpecSchema.safeParse(spec).success).toBe(false)
  })
})

describe("ShotSchema", () => {
  it("accepts each way of framing", () => {
    expect(ShotSchema.safeParse({ t: 0, full: true }).success).toBe(true)
    expect(
      ShotSchema.safeParse({ t: 0, region: [0, 0, 0.5, 0.5] }).success,
    ).toBe(true)
    expect(
      ShotSchema.safeParse({ t: 0, zoom: 2, center: [0.5, 0.5] }).success,
    ).toBe(true)
  })

  it("rejects mixed framings and positions outside 0..1", () => {
    expect(
      ShotSchema.safeParse({ t: 0, full: true, region: [0, 0, 1, 1] }).success,
    ).toBe(false)
    expect(ShotSchema.safeParse({ t: 0, zoom: 2 }).success).toBe(false)
    expect(
      ShotSchema.safeParse({ t: 0, zoom: 2, center: [1.5, 0.5] }).success,
    ).toBe(false)
  })
})

describe("PRESETS", () => {
  it("defines every preset name the schema accepts", () => {
    const names = EditSpecSchema.shape.preset.unwrap().options
    expect(Object.keys(PRESETS).sort()).toEqual([...names].sort())
  })
})

describe("schema/edit-spec.schema.json", () => {
  it("is up to date (run `yarn schema:build` if this fails)", () => {
    // Compared as data so that formatting differences do not matter.
    expect(JSON.parse(read("../../../schema/edit-spec.schema.json"))).toEqual(
      JSON.parse(buildJsonSchema()),
    )
  })
})
