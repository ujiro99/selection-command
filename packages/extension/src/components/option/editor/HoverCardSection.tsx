import { useMemo } from "react"
import { SelectField } from "@/components/option/field/SelectField"
import { SwitchField } from "@/components/option/field/SwitchField"
import {
  HOVER_CARD_SYSTEM_LANGUAGE,
  HOVER_CARD_TARGET_LANGUAGES,
} from "@/services/hoverCard/language"
import { getUILanguage, t as _t } from "@/services/i18n"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

// Codes that Intl.DisplayNames does not name as expected.
const DISPLAY_CODES: Record<string, string> = {
  iw: "he",
}

/** Name of the language in the UI language, e.g. "フランス語". */
const languageName = (code: string, names: Intl.DisplayNames | null) =>
  names?.of(DISPLAY_CODES[code] ?? code) ?? code

type HoverCardSectionProps = {
  form: any
}

/** Options of a HOVER_CARD command (translation). */
export const HoverCardSection = ({ form }: HoverCardSectionProps) => {
  const languageOptions = useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([getUILanguage()], { type: "language" })
    } catch {
      // Fall back to the codes.
    }
    const languages = HOVER_CARD_TARGET_LANGUAGES.map((code) => ({
      name: languageName(code, names),
      value: code as string,
    })).sort((a, b) => a.name.localeCompare(b.name))
    return [
      {
        name: t("hoverCardTargetLanguage_system", [
          languageName(getUILanguage(), names),
        ]),
        value: HOVER_CARD_SYSTEM_LANGUAGE,
      },
      ...languages,
    ]
  }, [])

  return (
    <>
      <SelectField
        control={form.control}
        name="hoverCardOption.targetLanguage"
        formLabel={t("hoverCardTargetLanguage")}
        options={languageOptions}
        fallbackValue={HOVER_CARD_SYSTEM_LANGUAGE}
      />
      <SwitchField
        control={form.control}
        name="hoverCardOption.wordLookup"
        formLabel={t("hoverCardWordLookup")}
        description={t("hoverCardWordLookup_desc")}
        // Commands saved before this option look up words.
        fallbackValue={true}
      />
    </>
  )
}
