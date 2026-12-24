import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { ShieldCheck, ExternalLink } from "lucide-react"

import { Form } from "@/components/ui/form"
import { SwitchField } from "@/components/option/field/SwitchField"
import { t as _t } from "@/services/i18n"
import { getHubLocale } from "@/services/hubShare"
import { Storage, STORAGE_KEY } from "@/services/storage"
import {
  PRIVACY_SETTING_KEYS,
  DEFAULT_PRIVACY_SETTINGS,
} from "@/services/analyticsSetting"
import { NEW_HUB_URL } from "@/const"
import type { PrivacySettings } from "@/types"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

// Values saved before a choice existed lack it, which counts as allowed.
const withDefaults = (
  value: PrivacySettings | undefined,
): Required<PrivacySettings> => ({ ...DEFAULT_PRIVACY_SETTINGS, ...value })

type PrivacySectionProps = {
  /** Called with each save, e.g. to show the saving indicator. */
  onSave?: (saving: Promise<unknown>) => void
}

/**
 * Settings section for the user's choices on sending data
 * (selection-command-hub#393), with a link to the privacy policy.
 * The choices are saved under their own storage key, apart from the other
 * settings, so this section loads and saves them by itself.
 */
export function PrivacySection({ onSave }: PrivacySectionProps) {
  const form = useForm<Required<PrivacySettings>>({
    defaultValues: DEFAULT_PRIVACY_SETTINGS,
  })
  const { reset, watch } = form

  // Load the choices, and follow changes made elsewhere (e.g. another tab
  // or another device).
  useEffect(() => {
    let active = true
    Storage.get<PrivacySettings>(STORAGE_KEY.PRIVACY).then((value) => {
      if (active) reset(withDefaults(value))
    })
    const removeListener = Storage.addListener<PrivacySettings | undefined>(
      STORAGE_KEY.PRIVACY,
      (value) => reset(withDefaults(value)),
    )
    return () => {
      active = false
      removeListener()
    }
  }, [reset])

  // Save the choices the user changes. Loading them (reset) is not a
  // change, so it saves nothing.
  useEffect(() => {
    const subscription = watch((values, { type }) => {
      if (type !== "change") return
      const saving = Storage.set<PrivacySettings>(
        STORAGE_KEY.PRIVACY,
        values,
      ).catch((e) => {
        console.error("Failed to save the privacy settings", e)
      })
      onSave?.(saving)
    })
    return () => subscription.unsubscribe()
  }, [watch, onSave])

  const privacyPolicyUrl = `${NEW_HUB_URL}/${getHubLocale()}/privacy`
  const sendStateLabels = {
    on: t("privacy_send_on"),
    off: t("privacy_send_off"),
  }

  return (
    <Form {...form}>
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
        {PRIVACY_SETTING_KEYS.map((name) => (
          <SwitchField
            key={name}
            control={form.control}
            name={name}
            formLabel={t(name)}
            description={t(`${name}_desc`)}
            tooltip={t(`${name}_tooltip`)}
            stateLabels={sendStateLabels}
            variant="list"
          />
        ))}
      </section>
    </Form>
  )
}
