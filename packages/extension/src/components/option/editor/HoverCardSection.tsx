import { useMemo } from "react"
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/ui/searchable-select"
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
import { currencyName, nativeCurrencyName } from "@/services/currency/format"
import { getUILanguage, t as _t } from "@/services/i18n"
import { TEST_IDS } from "@/testIds"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

/** Some languages write the names of languages and currencies in lowercase. */
const capitalize = (name: string, locale: string): string =>
  name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)

/** Name of the language in the given language, as a label: "Français". */
const languageLabel = (code: string, locale: string): string =>
  capitalize(languageName(code, locale), locale)

/** The second name of an option, left out when it is the same. */
const subNameOf = (name: string, subName: string): string | undefined =>
  name === subName ? undefined : subName

/** Each language in its own name and in the UI language. */
const buildLanguageOptions = (uiLanguage: string): SearchableOption[] =>
  HOVER_CARD_TARGET_LANGUAGES.map((code) => {
    const name = languageLabel(code, displayCode(code))
    return {
      value: code as string,
      name,
      subName: subNameOf(name, languageLabel(code, uiLanguage)),
      keywords: [code, languageName(code, "en")],
    }
  }).sort((a, b) => a.name.localeCompare(b.name))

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

/** Each currency by code, in the UI language and in its own language. */
const buildCurrencyOptions = (uiLanguage: string): SearchableOption[] =>
  TARGET_CURRENCIES.map((code) => {
    const name = capitalize(currencyName(code, uiLanguage), uiLanguage)
    return {
      value: code as string,
      code,
      name,
      subName: subNameOf(name, capitalize(nativeCurrencyName(code), "en")),
      // The English name also finds e.g. "Złoty" by "zloty".
      keywords: [currencyName(code, "en")],
    }
  })

type TargetSelectFieldProps = HoverCardSectionProps & {
  name: string
  label: string
  /** Value that follows the browser, and its label. */
  systemValue: string
  systemLabel: string
  options: SearchableOption[]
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
          <FormControl>
            <SearchableSelect
              className="hover:bg-hover transition-colors duration-150"
              data-testid={TEST_IDS.selectTrigger(field.name)}
              value={field.value ?? systemValue}
              onValueChange={field.onChange}
              leadingOption={{ value: systemValue, name: systemLabel }}
              options={options}
              searchLabel={t("targetSelect_search")}
              emptyLabel={t("targetSelect_noMatch")}
              itemTestId={TEST_IDS.selectItem}
            />
          </FormControl>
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
