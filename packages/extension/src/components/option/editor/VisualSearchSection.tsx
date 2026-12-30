import { SelectField } from "@/components/option/field/SelectField"
import { OpenModeToggleField } from "@/components/option/field/OpenModeToggleField"
import { VISUAL_SEARCH_PROVIDER_IDS } from "@/services/visualSearch/providerIds"
import { t as _t } from "@/services/i18n"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

type VisualSearchSectionProps = {
  form: any
}

/**
 * Editor options for a VISUAL_SEARCH command: backend provider and output
 * destination mode (reuses OpenModeToggleField with standard search modes).
 */
export const VisualSearchSection = ({ form }: VisualSearchSectionProps) => {
  return (
    <>
      <SelectField
        control={form.control}
        name="visualSearchOption.provider"
        formLabel={t("visualSearch_provider")}
        options={VISUAL_SEARCH_PROVIDER_IDS.map((id) => ({
          name: t(`visualSearch_provider_${id}`),
          value: id,
        }))}
      />
      <OpenModeToggleField
        control={form.control}
        name="visualSearchOption.openMode"
        formLabel={t("visualSearch_openMode")}
        type="search"
      />
    </>
  )
}
