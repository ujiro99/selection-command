import { describe, it, expect } from "vitest"
import DefaultSettings, {
  DefaultCommands,
  getDefaultCommands,
  getDefaultCommandSetKey,
  GLOBAL_DEFAULT_COMMAND_SET,
  COMMAND_SEARCH_ID,
  emptySettings,
} from "../defaultSettings"
import { INSERT, toInsertTemplate } from "@/services/pageAction"
import { getAiServicesFallback } from "@/services/aiPrompt"
import { COMMAND_SOURCE_TYPE, COMMAND_SOURCE_ID } from "@/const"
import { ONBOARDING_AI_PROMPT_COMMAND_ID } from "@/components/onboarding/onboardingCommand"
import { isLinkCommand } from "@/lib/commandGuards"
import { HOVER_CARD_SYSTEM_LANGUAGE } from "@/services/hoverCard/language"

const SYM_SELECTED_TEXT = toInsertTemplate(INSERT.SELECTED_TEXT)
const SYM_URL = toInsertTemplate(INSERT.URL)

const DefaultCommandsWithSource = DefaultCommands.map((cmd) => ({
  ...cmd,
  sourceType: COMMAND_SOURCE_TYPE.DEFAULT,
  sourceId: COMMAND_SOURCE_ID.DEFAULT,
}))

const ALL_LOCALES = [
  "ja",
  "zh-CN",
  "ko",
  "ru",
  "de",
  "fr",
  "es",
  "pt-BR",
  "pt",
  "hi",
  "id",
  "ms",
  "it",
  "en",
]

describe("getDefaultCommands", () => {
  it("DS-01: should return DefaultCommands for English locale", () => {
    expect(getDefaultCommands("en")).toEqual(DefaultCommandsWithSource)
    expect(getDefaultCommands("en-US")).toEqual(DefaultCommandsWithSource)
    expect(getDefaultCommands("en-GB")).toEqual(DefaultCommandsWithSource)
  })

  it("DS-02: should return DefaultCommands for unknown locale", () => {
    expect(getDefaultCommands("")).toEqual(DefaultCommandsWithSource)
    expect(getDefaultCommands(undefined)).toEqual(DefaultCommandsWithSource)
    expect(getDefaultCommands("xx")).toEqual(DefaultCommandsWithSource)
  })

  const localeExpectations: Array<{
    id: string
    locale: string
    expectedTitles: string[]
    amazonDomain?: string
    geminiTitlePart?: string
  }> = [
    {
      id: "DS-03",
      locale: "ja",
      expectedTitles: ["Yahoo! Japan"],
      amazonDomain: "amazon.co.jp",
      geminiTitlePart: "日本語",
    },
    { id: "DS-04", locale: "zh-CN", expectedTitles: ["百度", "哔哩哔哩"] },
    { id: "DS-05", locale: "ko", expectedTitles: ["네이버", "쿠팡"] },
    {
      id: "DS-06",
      locale: "ru",
      expectedTitles: ["Яндекс", "Ozon", "Wildberries"],
    },
    {
      id: "DS-07",
      locale: "de",
      expectedTitles: ["eBay"],
      amazonDomain: "amazon.de",
    },
    {
      id: "DS-08",
      locale: "fr",
      expectedTitles: ["leboncoin"],
      amazonDomain: "amazon.fr",
    },
    {
      id: "DS-09",
      locale: "es",
      expectedTitles: ["eBay", "El Corte Inglés", "AliExpress"],
      amazonDomain: "amazon.es",
    },
    {
      id: "DS-10",
      locale: "pt-BR",
      expectedTitles: ["Mercado Livre"],
      amazonDomain: "amazon.com.br",
    },
    { id: "DS-11", locale: "pt", expectedTitles: ["OLX"] },
    {
      id: "DS-12",
      locale: "hi",
      expectedTitles: ["Flipkart"],
      amazonDomain: "amazon.in",
    },
    { id: "DS-13", locale: "id", expectedTitles: ["Tokopedia", "Shopee"] },
    { id: "DS-14", locale: "ms", expectedTitles: ["Lazada", "Shopee"] },
    {
      id: "DS-15",
      locale: "it",
      expectedTitles: [],
      amazonDomain: "amazon.it",
    },
  ]

  it.each(localeExpectations)(
    "$id: $locale locale should include expected commands",
    ({ locale, expectedTitles, amazonDomain, geminiTitlePart }) => {
      const commands = getDefaultCommands(locale)
      expect(commands).not.toEqual(DefaultCommands)
      const titles = commands.map((c) => c.title)

      for (const title of expectedTitles) {
        expect(titles).toContain(title)
      }

      if (amazonDomain) {
        const amazonCmd = commands.find((c) => c.title === "Amazon")
        expect(amazonCmd).toBeDefined()
        expect((amazonCmd as any).searchUrl).toContain(amazonDomain)
      }

      if (geminiTitlePart) {
        expect(titles.some((t) => t.includes(geminiTitlePart))).toBe(true)
      }
    },
  )

  it("DS-16: all locale command sets should include a link preview command", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const linkCmd = commands.find(isLinkCommand)
      expect(
        linkCmd,
        `Missing link command for locale: ${locale}`,
      ).toBeDefined()
    }
  })

  it("DS-17: all locale command sets should include Google", () => {
    const locales = ALL_LOCALES.filter((l) => l !== "zh-CN")
    for (const locale of locales) {
      const commands = getDefaultCommands(locale)
      const googleCmd = commands.find((c) => c.title === "Google")
      expect(googleCmd, `Missing Google for locale: ${locale}`).toBeDefined()
    }
  })

  it("DS-18: should handle locale with underscore separator (e.g. zh_CN)", () => {
    const commands = getDefaultCommands("zh_CN")
    const titles = commands.map((c) => c.title)
    expect(titles).toContain("百度")
  })

  it("DS-19: all command IDs should be unique within each locale set", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const ids = commands.map((c) => c.id)
      const uniqueIds = new Set(ids)
      expect(uniqueIds.size, `Duplicate IDs found for locale: ${locale}`).toBe(
        ids.length,
      )
    }
  })

  it("DS-20: locale Gemini commands should use AI_PROMPT open mode", () => {
    const locales = ALL_LOCALES.filter((l) => l !== "en" && l !== "pt")
    for (const locale of locales) {
      const commands = getDefaultCommands(locale)
      const geminiCmds = commands.filter((c) => c.title.startsWith("Gemini"))
      expect(
        geminiCmds.length,
        `No Gemini command for locale: ${locale}`,
      ).toBeGreaterThan(0)
      for (const cmd of geminiCmds) {
        expect(
          (cmd as any).openMode,
          `Gemini in ${locale} should use AI_PROMPT`,
        ).toBe("aiPrompt")
        expect((cmd as any).aiPromptOption).toBeDefined()
        expect((cmd as any).aiPromptOption.serviceId).toBe("gemini")
        expect((cmd as any).aiPromptOption.prompt).toContain(SYM_SELECTED_TEXT)
        expect((cmd as any).pageActionOption).toBeUndefined()
      }
    }
  })

  it("DS-21: all locale command sets should include page summary, YouTube summary and translation AI prompt commands", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const aiPromptCmds = commands.filter(
        (c) => (c as any).openMode === "aiPrompt",
      )
      // Each locale should have at least 4 AI prompt commands
      // (explanation + page summary + YouTube summary + translation)
      expect(
        aiPromptCmds.length,
        `Locale ${locale} should have at least 4 AI prompt commands`,
      ).toBeGreaterThanOrEqual(4)
      // Page summary: uses {{Url}} in prompt
      const pageSummaryCmd = aiPromptCmds.find(
        (c) =>
          (c as any).aiPromptOption.prompt.includes(SYM_URL) &&
          !(c as any).aiPromptOption.prompt.toLowerCase().includes("youtube"),
      )
      expect(
        pageSummaryCmd,
        `Missing page summary command for locale: ${locale}`,
      ).toBeDefined()
      // YouTube summary: uses {{Url}} and mentions YouTube in prompt
      const youtubeSummaryCmd = aiPromptCmds.find(
        (c) =>
          (c as any).aiPromptOption.prompt.includes(SYM_URL) &&
          (c as any).aiPromptOption.prompt.toLowerCase().includes("youtube"),
      )
      expect(
        youtubeSummaryCmd,
        `Missing YouTube summary command for locale: ${locale}`,
      ).toBeDefined()
      // Translation: uses {{SelectedText}} in prompt, and refers to translation
      const translationCmd = aiPromptCmds.find(
        (c) =>
          (c as any).aiPromptOption.prompt.includes(SYM_SELECTED_TEXT) &&
          (c as any).aiPromptOption.prompt.match(
            /translat|翻[訳译]|互译|번역|перевод|переве|übersetz|tradu|terjemah|अनुवाद/i,
          ),
      )
      expect(
        translationCmd,
        `Missing translation command for locale: ${locale}`,
      ).toBeDefined()
    }
  })

  it("DS-23: all AI_PROMPT commands with serviceId 'gemini' should use the current Gemini icon URL", () => {
    const geminiService = getAiServicesFallback().find((s) => s.id === "gemini")
    expect(
      geminiService,
      "Gemini service must exist in ai-services.json",
    ).toBeDefined()
    const expectedIconUrl = geminiService!.faviconUrl
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const geminiAiCmds = commands.filter(
        (c) =>
          (c as any).openMode === "aiPrompt" &&
          (c as any).aiPromptOption?.serviceId === "gemini",
      )
      for (const cmd of geminiAiCmds) {
        expect(
          (cmd as any).iconUrl,
          `Gemini AI prompt command "${(cmd as any).title}" in locale "${locale}" should use the current Gemini icon URL`,
        ).toBe(expectedIconUrl)
      }
    }
  })

  it("DS-22: page summary and YouTube summary commands should use {{Url}} not {{SelectedText}}", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const aiPromptCmds = commands.filter(
        (c) => (c as any).openMode === "aiPrompt",
      )
      const urlBasedCmds = aiPromptCmds.filter((c) =>
        (c as any).aiPromptOption.prompt.includes(SYM_URL),
      )
      expect(
        urlBasedCmds.length,
        `Locale ${locale} should have at least 2 URL-based AI prompt commands`,
      ).toBeGreaterThanOrEqual(2)
      for (const cmd of urlBasedCmds) {
        expect(
          (cmd as any).aiPromptOption.prompt,
          `URL-based AI prompt in ${locale} should not contain {{SelectedText}}`,
        ).not.toContain(SYM_SELECTED_TEXT)
      }
    }
  })

  it("DS-24: all locale command sets should include a Search Commands on Hub command", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const cmd = commands.find((c) => c.id === COMMAND_SEARCH_ID)
      expect(
        cmd,
        `Missing command search command for locale: ${locale}`,
      ).toBeDefined()
      expect((cmd as any).openMode).toBe("popup")
      expect((cmd as any).searchUrl).toContain("%pageUrl")
    }
  })

  it("DS-33: locale command sets include the Translate command right before the Hub search command", () => {
    // The Translator API does not support Malay, so the "ms" set has none.
    for (const locale of ALL_LOCALES.filter((l) => l !== "ms")) {
      const commands = getDefaultCommands(locale)
      const index = commands.findIndex(
        (c) => (c as any).openMode === "hoverCard",
      )
      expect(index, `Missing Translate command for locale: ${locale}`).not.toBe(
        -1,
      )
      expect(commands[index + 1]?.id, locale).toBe(COMMAND_SEARCH_ID)
    }
  })

  it("DS-35: the Malay command set has no Translate command", () => {
    const commands = getDefaultCommands("ms")
    expect(commands.some((c) => (c as any).openMode === "hoverCard")).toBe(
      false,
    )
  })

  it("DS-34: the Translate command is a root hover card with the editor's translate defaults", () => {
    const cmd = DefaultCommands.find(
      (c) => (c as any).openMode === "hoverCard",
    ) as any
    expect(cmd.parentFolderId).toBeUndefined()
    expect(cmd.hoverCardOption).toEqual({
      provider: "translate",
      targetLanguage: HOVER_CARD_SYSTEM_LANGUAGE,
      wordLookup: false,
    })
  })

  it("DS-25: no locale command set includes the onboarding AiPrompt command", () => {
    // The onboarding page adds it to the menu only during its AiPrompt step.
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      const cmd = commands.find((c) => c.id === ONBOARDING_AI_PROMPT_COMMAND_ID)
      expect(cmd, `Unexpected onboarding command: ${locale}`).toBeUndefined()
    }
  })
})

describe("default menu layout", () => {
  const folderIds = DefaultSettings.folders.map((f) => f.id)
  const folderId = (title: string) =>
    DefaultSettings.folders.find((f) => f.title === title)?.id

  it("DS-27: default folders are Search, AI, Media and Action in that order", () => {
    expect(DefaultSettings.folders.map((f) => f.title)).toEqual([
      "Search",
      "AI",
      "Media",
      "Action",
    ])
  })

  it("DS-28: every command belongs to the root or an existing folder, and no folder is empty", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      for (const cmd of commands) {
        if (cmd.parentFolderId == null) continue
        expect(folderIds, `${locale}: ${cmd.title}`).toContain(
          cmd.parentFolderId,
        )
      }
      for (const id of folderIds) {
        expect(
          commands.some((c) => c.parentFolderId === id),
          `${locale}: empty folder ${id}`,
        ).toBe(true)
      }
    }
  })

  it("DS-29: the AI folder comes right after the Search folder in the menu", () => {
    // Menu folders are ordered by the first command found in each of them.
    for (const locale of ALL_LOCALES) {
      const order: string[] = []
      for (const cmd of getDefaultCommands(locale)) {
        const id = cmd.parentFolderId
        if (id != null && !order.includes(id)) order.push(id)
      }
      expect(order, locale).toEqual([
        folderId("Search"),
        folderId("AI"),
        folderId("Media"),
        folderId("Action"),
      ])
    }
  })

  it("DS-30: no locale command set includes Google Drive", () => {
    for (const locale of ALL_LOCALES) {
      const commands = getDefaultCommands(locale)
      expect(
        commands.some((c) => {
          if (!c.searchUrl) return false
          try {
            const host = new URL(c.searchUrl).hostname
            return (
              host === "drive.google.com" || host.endsWith(".drive.google.com")
            )
          } catch {
            return false
          }
        }),
        locale,
      ).toBe(false)
    }
  })
})

describe("followBrowserZoom default", () => {
  it("DS-26: new installs do not follow the browser zoom", () => {
    expect(DefaultSettings.followBrowserZoom).toBe(false)
    expect(emptySettings.followBrowserZoom).toBe(false)
  })
})

describe("getDefaultCommandSetKey", () => {
  it("DS-31: returns the key of the set getDefaultCommands uses for the locale", () => {
    expect(getDefaultCommandSetKey("ja")).toBe("ja")
    expect(getDefaultCommandSetKey("pt-BR")).toBe("pt-br")
    expect(getDefaultCommandSetKey("pt_PT")).toBe("pt")
    expect(getDefaultCommandSetKey("zh_TW")).toBe("zh")
    expect(getDefaultCommandSetKey("es_419")).toBe("es")
  })

  it("DS-32: returns the global key for locales without a set of their own", () => {
    expect(getDefaultCommandSetKey("en-GB")).toBe(GLOBAL_DEFAULT_COMMAND_SET)
    expect(getDefaultCommandSetKey("tr")).toBe(GLOBAL_DEFAULT_COMMAND_SET)
    expect(getDefaultCommandSetKey(undefined)).toBe(GLOBAL_DEFAULT_COMMAND_SET)
    expect(getDefaultCommands("tr").map((c) => c.id)).toEqual(
      DefaultCommands.map((c) => c.id),
    )
  })
})
