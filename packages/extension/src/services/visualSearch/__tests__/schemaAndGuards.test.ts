import { describe, it, expect } from "vitest"
import { OPEN_MODE } from "@/const"
import {
  isVisualSearchCommand,
  commandSupportsInput,
} from "@/lib/commandGuards"
import {
  commandSchema,
  VISUAL_SEARCH_DEFAULT_ICON_URL,
} from "@/types/schema"

describe("visualSearch schema and guards", () => {
  it("parses a valid VISUAL_SEARCH command with defaults", () => {
    const parsed = commandSchema.parse({
      id: "vs-1",
      openMode: OPEN_MODE.VISUAL_SEARCH,
    })
    expect(parsed.openMode).toBe(OPEN_MODE.VISUAL_SEARCH)
    if (parsed.openMode === OPEN_MODE.VISUAL_SEARCH) {
      expect(parsed.title).toBe("Google Lens")
      expect(parsed.iconUrl).toBe(VISUAL_SEARCH_DEFAULT_ICON_URL)
      expect(parsed.visualSearchOption).toEqual({
        provider: "googleLens",
        openMode: OPEN_MODE.SIDE_PANEL,
      })
    }
  })

  it("rejects unknown visual search providers", () => {
    const res = commandSchema.safeParse({
      id: "vs-bad",
      openMode: OPEN_MODE.VISUAL_SEARCH,
      visualSearchOption: {
        provider: "unsupportedProvider",
        openMode: OPEN_MODE.SIDE_PANEL,
      },
    })
    expect(res.success).toBe(false)
  })

  it("separates text and region input compatibility cleanly", () => {
    const textCmd = {
      id: "t-1",
      title: "Google",
      iconUrl: "https://example.com/icon.png",
      openMode: OPEN_MODE.SIDE_PANEL,
      searchUrl: "https://www.google.com/search?q=%s",
    }
    const visualCmd = {
      id: "vs-1",
      title: "Google Lens",
      iconUrl: VISUAL_SEARCH_DEFAULT_ICON_URL,
      openMode: OPEN_MODE.VISUAL_SEARCH,
      visualSearchOption: {
        provider: "googleLens" as const,
        openMode: OPEN_MODE.SIDE_PANEL,
      },
    }

    expect(isVisualSearchCommand(visualCmd)).toBe(true)
    expect(isVisualSearchCommand(textCmd)).toBe(false)

    expect(commandSupportsInput(textCmd, "text")).toBe(true)
    expect(commandSupportsInput(textCmd, "region")).toBe(false)

    expect(commandSupportsInput(visualCmd, "region")).toBe(true)
    // Visual Search is also listed in the normal text-selection popup as an
    // invocation trigger (ignoring the selected text itself).
    expect(commandSupportsInput(visualCmd, "text")).toBe(true)
  })
})
