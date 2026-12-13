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
  displayCode,
  languageName,
} from "@/services/hoverCard/language"
import {
  CURRENCY_SYSTEM,
  TARGET_CURRENCIES,
  resolveTargetCurrency,
} from "@/services/currency/currencies"
import { currencyName } from "@/services/currency/format"
import { getUILanguage, t as _t } from "@/services/i18n"
import { TEST_IDS } from "@/testIds"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

/** Name of the language in the given language, as a label: "Français". */
const languageLabel = (code: string, locale: string): string => {
  const name = languageName(code, locale)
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
    const native = languageLabel(code, displayCode(code))
    const local = languageLabel(code, uiLanguage)
    return {
      value: code as string,
      label: native === local ? native : `${native} (${local})`,
      sortKey: native,
    }
  }).sort((a, b) => a.sortKey.localeCompare(b.sortKey))

type HoverCardSectionProps = {
  form: any
}

/** Options of a HOVER_CARD command: translation or currency conversion. */
export const HoverCardSection = ({ form }: HoverCardSectionProps) => {
  const provider = form.watch("hoverCardOption.provider")
  return provider === "currency" ? (
    <CurrencySection form={form} />
  ) : (
    <TranslateSection form={form} />
  )
}

type CurrencyOption = { value: string; label: string }

/** Each currency as "JPY · Japanese Yen", in the UI language, by code. */
const buildCurrencyOptions = (uiLanguage: string): CurrencyOption[] =>
  TARGET_CURRENCIES.map((code) => ({
    value: code as string,
    label: `${code} · ${currencyName(code, uiLanguage)}`,
  }))

/** Options of the currency conversion. */
const CurrencySection = ({ form }: HoverCardSectionProps) => {
  const uiLanguage = getUILanguage()
  const currencyOptions = useMemo(
    () => buildCurrencyOptions(uiLanguage),
    [uiLanguage],
  )
  const systemLabel = t("hoverCardTargetCurrency_system", [
    resolveTargetCurrency(undefined, uiLanguage),
  ])
  return (
    <FormField
      control={form.control}
      name="hoverCardOption.targetCurrency"
      render={({ field }) => (
        <FormItem className="flex items-center gap-1">
          <div className="w-2/6">
            <FormLabel>
              <span>{t("hoverCardTargetCurrency")}</span>
            </FormLabel>
          </div>
          <div className="w-4/6">
            <Select
              onValueChange={field.onChange}
              value={field.value ?? CURRENCY_SYSTEM}
            >
              <FormControl>
                <SelectTrigger
                  className="hover:bg-hover relative transition-colors duration-150"
                  data-testid={TEST_IDS.selectTrigger(field.name)}
                >
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent className="w-[min(720px,90vw)]">
                <SelectItem
                  value={CURRENCY_SYSTEM}
                  className="hover:bg-hover focus:bg-hover"
                >
                  {systemLabel}
                </SelectItem>
                <SelectGroup className="mt-1 grid grid-cols-3 border-t pt-1">
                  {currencyOptions.map((o) => (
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
  )
}

/** Options of the translation. */
const TranslateSection = ({ form }: HoverCardSectionProps) => {
  const uiLanguage = getUILanguage()
  const languageOptions = useMemo(
    () => buildLanguageOptions(uiLanguage),
    [uiLanguage],
  )
  const systemLabel = t("hoverCardTargetLanguage_system", [
    languageLabel(uiLanguage, uiLanguage),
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
        addon={(checked) =>
          !checked && (
            <RecommendBadge>
              {t("hoverCardWordLookup_recommend")}
            </RecommendBadge>
          )
        }
      />
    </>
  )
}
