import { useEffect, useState } from "react"
import { Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogPortal,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { InputMenu } from "@/components/pageAction/InputPopup"
import {
  convSymbolsToReadableKeys,
  convReadableKeysToSymbols,
} from "@/services/pageAction"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"
import type { UserVariable } from "@/types"

import zc from "@/components/zoomCompensation.module.css"

type InputEditorProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string | null
  onSubmit: (value: string) => void
  portal?: boolean
  userVariables?: Array<UserVariable>
  /** When true, exposes the File Attach menu (including CapturedImage) for filePaste steps. */
  showFilePaste?: boolean
  /** When true, disables saving an empty value (e.g. when converting to a filePaste step). */
  requireNonEmpty?: boolean
}

export function InputEditor(props: InputEditorProps) {
  const defaultVal = convSymbolsToReadableKeys(props.value ?? "")
  const [textarea, setTextarea] = useState<HTMLTextAreaElement | null>(null)
  const [hasValue, setHasValue] = useState(defaultVal.trim().length > 0)

  useEffect(() => {
    setHasValue(defaultVal.trim().length > 0)
  }, [defaultVal, props.open])

  useEffect(() => {
    if (!textarea) return
    const sync = () => setHasValue(textarea.value.trim().length > 0)
    sync()
    textarea.addEventListener("input", sync)
    return () => textarea.removeEventListener("input", sync)
  }, [textarea])

  const saveDisabled = props.requireNonEmpty === true && !hasValue

  const handleSubmit = () => {
    if (saveDisabled) return
    props.onSubmit(convReadableKeysToSymbols(textarea?.value || ""))
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPortal portal={props.portal}>
        {/* The sm layout is pinned (max-w-125, space-x-2): breakpoints
            follow the viewport width in CSS px, which changes with the
            browser zoom. */}
        <DialogContent className={cn("max-w-125", zc.border, zc.shadowLg)}>
          <DialogHeader>
            <DialogTitle>
              <span className="mr-2">✏️</span>
              {t("PageAction_InputEditor_title")}
            </DialogTitle>
            <DialogDescription>
              {t("PageAction_InputEditor_description")}
            </DialogDescription>
          </DialogHeader>
          <div className="retative">
            <InputMenu
              targetElm={textarea}
              className="w-fit relative left-full -translate-x-full -top-1"
              hideFilePaste={!props.showFilePaste}
              userVariables={props.userVariables}
            />
            <Textarea
              id="input-action"
              placeholder={t("PageAction_InputEditor_placeholder")}
              rows={4}
              defaultValue={defaultVal}
              ref={setTextarea}
              className={cn("text-sm lg:text-sm", zc.border)}
            />
          </div>
          <DialogFooter className="flex flex-row justify-end gap-2 space-x-2">
            <DialogClose asChild>
              <Button variant="secondary">
                {t("PageAction_InputEditor_cancel")}
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={saveDisabled}
            >
              <Save size={16} className="mr-0.5" />
              {t("PageAction_InputEditor_save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  )
}
