import type { Control, FieldValues } from "react-hook-form"
import { ShieldCheck, ExternalLink } from "lucide-react"

import { SwitchField } from "@/components/option/field/SwitchField"
import { t as _t } from "@/services/i18n"
import { getHubLocale } from "@/services/hubShare"
import type { PrivacySettings } from "@/services/analyticsSetting"
import { NEW_HUB_URL } from "@/const"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

type PrivacySectionProps<T extends FieldValues & PrivacySettings> = {
  control: Control<T>
}

// Switches for the user's choices on sending data, in display order.
const PRIVACY_FIELDS = [
  "analyticsEnabled",
  "commandCountEnabled",
  "errorReportEnabled",
] as const satisfies ReadonlyArray<keyof PrivacySettings>

/**
 * Settings section for the user's choices on sending data
 * (selection-command-hub#393), with a link to the privacy policy.
 */
export function PrivacySection<T extends FieldValues & PrivacySettings>({
  control,
}: PrivacySectionProps<T>) {
  const privacyPolicyUrl = `${NEW_HUB_URL}/${getHubLocale()}/privacy`
  const sendStateLabels = {
    on: t("privacy_send_on"),
    off: t("privacy_send_off"),
  }

  return (
    <section id="privacy" className="space-y-3">
      <h3 className="text-xl font-semibold flex items-center">
        <ShieldCheck
          size={22}
          className="mr-2 stroke-gray-600 dark:stroke-gray-400"
        />
        {t("privacy")}
      </h3>
      <p className="mb-5 space-y-1">
        <span className="text-base inline-block">{t("privacy_desc")}</span>
        <a
          href={privacyPolicyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
        >
          {t("privacy_policy_link")}
          <ExternalLink size={14} />
        </a>
      </p>
      {PRIVACY_FIELDS.map((name) => (
        <SwitchField
          key={name}
          control={control}
          name={name}
          formLabel={t(name)}
          description={t(`${name}_desc`)}
          tooltip={t(`${name}_tooltip`)}
          stateLabels={sendStateLabels}
          variant="list"
        />
      ))}
    </section>
  )
}
