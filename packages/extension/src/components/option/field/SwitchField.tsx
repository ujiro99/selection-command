import { useId } from "react"
import { Switch } from "@/components/ui/switch"

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form"
import { InfoTooltip } from "./InfoTooltip"
import { cn } from "@/lib/utils"

type VariantType = "default" | "list"

/** Texts that tell the current state of a switch, e.g. "Send" / "Don't send". */
export type SwitchStateLabels = {
  on: string
  off: string
}

/**
 * Shows the label of the current state. Both labels share one grid cell and
 * the inactive one is only hidden, so the width stays the same when the
 * state changes and the switch next to it does not move.
 */
const SwitchStateLabel = ({
  checked,
  labels,
}: {
  checked: boolean
  labels: SwitchStateLabels
}) => (
  // The switch itself exposes its state, so the text is for sighted users only.
  <span
    aria-hidden="true"
    className="grid text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap"
  >
    <span className={cn("[grid-area:1/1]", !checked && "invisible")}>
      {labels.on}
    </span>
    <span className={cn("[grid-area:1/1]", checked && "invisible")}>
      {labels.off}
    </span>
  </span>
)

type SwitchFieldType = {
  control: any
  name: string
  formLabel: string
  description?: string
  tooltip?: string
  /** Shown while the value is unset, e.g. for settings saved before it existed. */
  fallbackValue?: boolean
  /** Shown on the right of the switch, e.g. a recommendation while it is off. */
  addon?: (checked: boolean) => React.ReactNode
  /** Shown on the right of the switch to tell its current state. */
  stateLabels?: SwitchStateLabels
  variant?: VariantType
  className?: string
}

export const SwitchField = ({
  control,
  name,
  formLabel,
  description,
  tooltip,
  fallbackValue,
  addon,
  stateLabels,
  variant = "default",
  className,
}: SwitchFieldType) => {
  const isListVariant = variant === "list"
  const labelId = useId()

  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => {
        const checked = Boolean(field.value ?? fallbackValue)
        return (
          <FormItem className={cn("flex items-center gap-2", className)}>
            {/* The list variant gives the control only the width it needs, so
              that a state label fits in any language. */}
            <div className={cn("w-2/6", isListVariant && "w-auto flex-1")}>
              <div className={cn(tooltip && "flex items-center gap-1")}>
                {/* Plain text, not a <label>, so that clicking the name does
                    not toggle the switch. It still names the switch through
                    aria-labelledby. */}
                <span
                  id={labelId}
                  className="text-sm font-semibold leading-none"
                >
                  {formLabel}
                </span>
                {tooltip && <InfoTooltip text={tooltip} />}
              </div>
              {description && <FormDescription>{description}</FormDescription>}
            </div>
            <div
              className={cn(
                "w-4/6 px-1",
                isListVariant && "w-auto shrink-0 px-0",
              )}
            >
              <div
                className={cn(
                  "flex items-center gap-2",
                  isListVariant && "justify-end",
                )}
              >
                {/* Clicking the state label toggles the switch as well. */}
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <FormControl>
                    <Switch
                      checked={checked}
                      onCheckedChange={field.onChange}
                      aria-labelledby={labelId}
                    />
                  </FormControl>
                  {stateLabels && (
                    <SwitchStateLabel checked={checked} labels={stateLabels} />
                  )}
                </label>
                {addon?.(checked)}
              </div>
              <FormMessage />
            </div>
          </FormItem>
        )
      }}
    />
  )
}
