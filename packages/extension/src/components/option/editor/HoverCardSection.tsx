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
  CURRENCY_NATIVE_LOCALES,
  CURRENCY_SYSTEM,
  TARGET_CURRENCIES,
  resolveTargetCurrency,
} from "@/services/currency/currencies"
import { currencyName } from "@/services/currency/format"
import { getUILanguage, t as _t } from "@/services/i18n"
import { TEST_IDS } from "@/testIds"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

/** Some languages write the names of languages and currencies in lowercase. */
const capitalize = (name: string, locale: string): string =>
  name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)

/** The native name with the one in the UI language, or one if the same. */
const nativeAndLocal = (native: string, local: string): string =>
  native === local ? native : `${native} (${local})`

/** Name of the language in the given language, as a label: "Français". */
const languageLabel = (code: string, locale: string): string =>
  capitalize(languageName(code, locale), locale)

/** An option of the select of what to convert into. */
type TargetOption = { value: string; label: string }

type LanguageOption = TargetOption & { sortKey: string }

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
      label: nativeAndLocal(native, local),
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

/**
 * Each currency by code, with its name in its own language and in the UI
 * language, e.g. "KRW · 대한민국 원 (South Korean Won)".
 */
const buildCurrencyOptions = (uiLanguage: string): TargetOption[] =>
  TARGET_CURRENCIES.map((code) => {
    const nameIn = (locale: string) =>
      capitalize(currencyName(code, locale), locale)
    const native = nameIn(CURRENCY_NATIVE_LOCALES[code])
    return {
      value: code as string,
      label: `${code} · ${nativeAndLocal(native, nameIn(uiLanguage))}`,
    }
  })

type TargetSelectFieldProps = HoverCardSectionProps & {
  name: string
  label: string
  /** Value that follows the browser, and its label. */
  systemValue: string
  systemLabel: string
  options: TargetOption[]
}

/** Select of what to convert into: a language or a currency. */
const TargetSelectField = ({
  form,
  name,
  label,
  systemValue,
  systemLabel,
  options,
}: TargetSelectFieldProps) => (
  <FormField
    control={form.control}
    name={name}
    render={({ field }) => (
      <FormItem className="flex items-center gap-2">
        <div className="w-2/6">
          <FormLabel>
            <span>{label}</span>
          </FormLabel>
        </div>
        <div className="w-4/6">
          <Select
            onValueChange={field.onChange}
            value={field.value ?? systemValue}
          >
            <FormControl>
              <SelectTrigger
                className="hover:bg-hover relative transition-colors duration-150"
                data-testid={TEST_IDS.selectTrigger(field.name)}
              >
                <SelectValue />
              </SelectTrigger>
            </FormControl>
            {/* Many options: lay them out in columns, not one long list. */}
            <SelectContent className="w-[min(720px,90vw)]">
              <SelectItem
                value={systemValue}
                className="hover:bg-hover focus:bg-hover"
              >
                {systemLabel}
              </SelectItem>
              <SelectGroup className="mt-1 grid grid-cols-3 border-t pt-1">
                {options.map((o) => (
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

/** Options of the currency conversion. */
const CurrencySection = ({ form }: HoverCardSectionProps) => {
  const uiLanguage = getUILanguage()
  const options = useMemo(() => buildCurrencyOptions(uiLanguage), [uiLanguage])
  return (
    <TargetSelectField
      form={form}
      name="hoverCardOption.targetCurrency"
      label={t("hoverCardTargetCurrency")}
      systemValue={CURRENCY_SYSTEM}
      systemLabel={t("hoverCardTargetCurrency_system", [
        resolveTargetCurrency(undefined, uiLanguage),
      ])}
      options={options}
    />
  )
}

/** Options of the translation. */
const TranslateSection = ({ form }: HoverCardSectionProps) => {
  const uiLanguage = getUILanguage()
  const options = useMemo(() => buildLanguageOptions(uiLanguage), [uiLanguage])

  return (
    <>
      <TargetSelectField
        form={form}
        name="hoverCardOption.targetLanguage"
        label={t("hoverCardTargetLanguage")}
        systemValue={HOVER_CARD_SYSTEM_LANGUAGE}
        systemLabel={t("hoverCardTargetLanguage_system", [
          languageLabel(uiLanguage, uiLanguage),
        ])}
        options={options}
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
