import { useEffect, useRef, useState } from "react"
import clsx from "clsx"
import { AlertCircle, Check, Copy } from "lucide-react"
import css from "@/components/result/ResultPopup.module.css"
import {
  fontPropertyName,
  fontStyleEntries,
  toCssText,
} from "@/services/textStyle/fontStyle"
import { t } from "@/services/i18n"

// How long the button tells that the styles were copied.
const COPIED_MS = 1500

type CopyState = "idle" | "copied" | "failed"

type Props = {
  styles: FontCSS
}

/**
 * The font styles of the selected text, with a button to copy them as CSS.
 * Shown both in the hover card window and in the result popup.
 */
export function TextStyle({ styles }: Props) {
  const [copyState, setCopyState] = useState<CopyState>("idle")
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    // The clipboard of the window the button is in: in Picture-in-Picture,
    // the window of this script has no focus and may not write.
    const view = e.currentTarget.ownerDocument.defaultView ?? window
    window.clearTimeout(timer.current)
    try {
      await view.navigator.clipboard.writeText(toCssText(styles))
      setCopyState("copied")
    } catch (err) {
      console.warn("Failed to copy the text styles", err)
      setCopyState("failed")
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopyState("idle"), COPIED_MS)
  }

  const copyLabel =
    copyState === "copied"
      ? t("HoverCard_textStyle_copied")
      : copyState === "failed"
        ? t("HoverCard_textStyle_copyFailed")
        : t("HoverCard_textStyle_copy")

  return (
    <div className={css.resultTableContainer}>
      <table className={css.resultTable}>
        <thead className={css.resultTableHeader}>
          <tr>
            <th>Property</th>
            <th>
              <div className={css.resultTableValueHeader}>
                Value
                <button
                  type="button"
                  className={clsx(css.resultPopupButton, css.resultTableCopy)}
                  onClick={(e) => void copy(e)}
                >
                  {copyState === "idle" && <Copy aria-hidden />}
                  {copyState === "copied" && (
                    <Check className={css.buttonSuccess} aria-hidden />
                  )}
                  {copyState === "failed" && <AlertCircle aria-hidden />}
                  <span aria-live="polite">{copyLabel}</span>
                </button>
              </div>
            </th>
          </tr>
        </thead>
        <tbody className={css.resultTableBody}>
          {fontStyleEntries(styles).map(([key, value]) => (
            <tr key={key}>
              <td className={css.resultTableProperty}>
                {fontPropertyName(key)}
              </td>
              <td className={css.resultTableValue}>
                {key === "color" && (
                  <span
                    className={css.resultTableSwatch}
                    style={{ backgroundColor: value }}
                    aria-hidden
                  />
                )}
                {value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
