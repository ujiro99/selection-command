import { AlertCircle, Check, Copy } from "lucide-react"
import css from "@/components/result/ResultPopup.module.css"
import {
  fontPropertyName,
  fontStyleEntries,
  toCssText,
} from "@/services/textStyle/fontStyle"
import { useCopy } from "@/hooks/useCopy"
import { t } from "@/services/i18n"

type Props = {
  styles: FontCSS
}

/**
 * The font styles of the selected text, with a button to copy them as CSS.
 * Shown both in the hover card window and in the result popup.
 */
export function TextStyle({ styles }: Props) {
  const { state: copyState, copy } = useCopy()
  const copyLabel =
    copyState === "copied"
      ? t("HoverCard_textStyle_copied")
      : copyState === "failed"
        ? t("HoverCard_textStyle_copyFailed")
        : t("HoverCard_textStyle_copy")

  return (
    <table className={css.resultTable}>
      <thead className={css.resultTableHeader}>
        <tr>
          <th>Property</th>
          <th>
            <div className={css.resultTableValueHeader}>
              Value
              <button
                type="button"
                className={css.resultTableCopy}
                onClick={(e) => void copy(e, toCssText(styles))}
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
            <td className={css.resultTableProperty}>{fontPropertyName(key)}</td>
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
  )
}
