import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/option/field/SelectField"
import { OpenModeToggleField } from "@/components/option/field/OpenModeToggleField"
import { VISUAL_SEARCH_PROVIDER_IDS } from "@/services/visualSearch/providerIds"
import {
  hasAllUrlsCapturePermission,
  requestAllUrlsCapturePermission,
  revokeAllUrlsCapturePermission,
} from "@/services/visualSearch/permissions"
import { t as _t } from "@/services/i18n"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

type VisualSearchSectionProps = {
  form: any
}

/**
 * Editor options for a VISUAL_SEARCH command: backend provider, output
 * destination mode (reuses OpenModeToggleField with standard search modes),
 * and the optional `<all_urls>` host permission for in-page popup capture.
 */
export const VisualSearchSection = ({ form }: VisualSearchSectionProps) => {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)

  const refreshPermission = useCallback(async () => {
    const granted = await hasAllUrlsCapturePermission()
    setHasPermission(granted)
  }, [])

  useEffect(() => {
    void refreshPermission()
    const onChanged = () => {
      void refreshPermission()
    }
    chrome?.permissions?.onAdded?.addListener(onChanged)
    chrome?.permissions?.onRemoved?.addListener(onChanged)
    return () => {
      chrome?.permissions?.onAdded?.removeListener(onChanged)
      chrome?.permissions?.onRemoved?.removeListener(onChanged)
    }
  }, [refreshPermission])

  const handleEnable = async () => {
    setBusy(true)
    setDenied(false)
    try {
      const granted = await requestAllUrlsCapturePermission()
      setHasPermission(granted)
      if (!granted) {
        setDenied(true)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async () => {
    setBusy(true)
    setDenied(false)
    try {
      await revokeAllUrlsCapturePermission()
      await refreshPermission()
    } finally {
      setBusy(false)
    }
  }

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
      <div className="flex flex-col gap-1.5 rounded-md border border-border p-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">
              {t("visualSearch_capturePermission")}
            </span>
            <span className="text-muted-foreground">
              {hasPermission === null
                ? t("visualSearch_capturePermission_checking")
                : hasPermission
                  ? t("visualSearch_capturePermission_granted")
                  : t("visualSearch_capturePermission_notGranted")}
            </span>
          </div>
          {hasPermission ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={handleRevoke}
            >
              {t("visualSearch_capturePermission_revoke")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || hasPermission === null}
              onClick={handleEnable}
            >
              {t("visualSearch_capturePermission_enable")}
            </Button>
          )}
        </div>
        {denied && (
          <span className="text-destructive">
            {t("visualSearch_capturePermission_denied")}
          </span>
        )}
      </div>
    </>
  )
}
