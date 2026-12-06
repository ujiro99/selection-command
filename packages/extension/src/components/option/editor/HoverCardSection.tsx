import { useMemo } from "react"
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SwitchField } from "@/components/option/field/SwitchField"
import { RecommendBadge } from "@/components/RecommendBadge"
import {
  HOVER_CARD_SYSTEM_LANGUAGE,
  HOVER_CARD_TARGET_LANGUAGES,
} from "@/services/hoverCard/language"
import { getUILanguage, t as _t } from "@/services/i18n"
import { TEST_IDS } from "@/testIds"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

// Codes that Intl.DisplayNames does not name as expected.
const DISPLAY_CODES: Record<string, string> = {
  iw: "he",
  // "zh" alone is named "Chinese"; the Translator API means Simplified.
  zh: "zh-Hans",
}

const displayNames = (locale: string): Intl.DisplayNames | null => {
  try {
    return new Intl.DisplayNames([locale], { type: "language" })
  } catch {
    return null
  }
}

/** Name of the language in the given language, e.g. "français". */
const languageName = (code: string, locale: string): string => {
  const display = DISPLAY_CODES[code] ?? code
  const name = displayNames(locale)?.of(display) ?? code
  // Some languages write their own name in lowercase.
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
}

type LanguageOption = { value: string; label: string; sortKey: string }

/**
 * Each language in its own name and in the UI language,
 * e.g. "Français (フランス語)". One name when they are the same.
 */
const buildLanguageOptions = (uiLanguage: string): LanguageOption[] =>
  HOVER_CARD_TARGET_LANGUAGES.map((code) => {
    const native = languageName(code, DISPLAY_CODES[code] ?? code)
    const local = languageName(code, uiLanguage)
    return {
      value: code as string,
      label: native === local ? native : `${native} (${local})`,
      sortKey: native,
    }
  }).sort((a, b) => a.sortKey.localeCompare(b.sortKey))

type HoverCardSectionProps = {
  form: any
}

/** Options of a HOVER_CARD command (translation). */
export const HoverCardSection = ({ form }: HoverCardSectionProps) => {
  const uiLanguage = getUILanguage()
  const languageOptions = useMemo(
    () => buildLanguageOptions(uiLanguage),
    [uiLanguage],
  )
  const wordLookup = form.watch("hoverCardOption.wordLookup") === true
  const systemLabel = t("hoverCardTargetLanguage_system", [
    languageName(uiLanguage, uiLanguage),
  ])

  return (
    <>
      <FormField
        control={form.control}
        name="hoverCardOption.targetLanguage"
        render={({ field }) => (
          <FormItem className="flex items-center gap-1">
            <div className="w-2/6">
              <FormLabel>
                <span>{t("hoverCardTargetLanguage")}</span>
              </FormLabel>
            </div>
            <div className="w-4/6">
              <Select
                onValueChange={field.onChange}
                value={field.value ?? HOVER_CARD_SYSTEM_LANGUAGE}
              >
                <FormControl>
                  <SelectTrigger
                    className="hover:bg-hover relative transition-colors duration-150"
                    data-testid={TEST_IDS.selectTrigger(field.name)}
                  >
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                {/* Many languages: lay them out in columns, not one long list. */}
                <SelectContent className="w-[min(720px,90vw)]">
                  <SelectItem
                    value={HOVER_CARD_SYSTEM_LANGUAGE}
                    className="hover:bg-hover focus:bg-hover"
                  >
                    {systemLabel}
                  </SelectItem>
                  <SelectGroup className="mt-1 grid grid-cols-3 border-t pt-1">
                    {languageOptions.map((o) => (
                      <SelectItem
                        key={o.value}
                        value={o.value}
                        className="hover:bg-hover focus:bg-hover"
                        data-testid={TEST_IDS.selectItem(o.value)}
                      >
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FormMessage />
            </div>
          </FormItem>
        )}
      />
      <SwitchField
        control={form.control}
        name="hoverCardOption.wordLookup"
        formLabel={t("hoverCardWordLookup")}
        description={t("hoverCardWordLookup_desc")}
        tooltip={t("hoverCardWordLookup_tooltip")}
        // Off unless turned on: it sends the word to Wiktionary (opt-in).
        fallbackValue={false}
      />
      {!wordLookup && (
        // Aligned with the switch column of the field above.
        <div className="-mt-1 flex">
          <div className="w-2/6" />
          <div className="w-4/6 px-1">
            <RecommendBadge>{t("hoverCardWordLookup_recommend")}</RecommendBadge>
          </div>
        </div>
      )}
    </>
  )
}
