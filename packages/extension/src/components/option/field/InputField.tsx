import { Input } from "@/components/ui/input"
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form"
import { OptionMenuImage } from "@/components/option/OptionMenuImage"
import { InfoTooltip } from "./InfoTooltip"

type InputFieldType = {
  control: any
  name: string
  formLabel: string
  inputProps: React.ComponentProps<typeof Input>
  unit?: string
  description?: string
  inputDescription?: string
  tooltip?: string
  /** Test id for the tooltip's info icon. */
  tooltipTestId?: string
  previewUrl?: string
  previewSvg?: string
}

import { isEmpty, cn } from "@/lib/utils"

export const InputField = ({
  control,
  name,
  formLabel,
  inputProps,
  unit,
  description,
  inputDescription,
  tooltip,
  tooltipTestId,
  previewUrl,
  previewSvg,
}: InputFieldType) => {
  const hasPreview = !isEmpty(previewUrl) || !isEmpty(previewSvg)

  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex items-center gap-2">
          <div className="w-2/6">
            <div className={cn(tooltip && "flex items-center gap-1 mr-1")}>
              <FormLabel>
                <span>{formLabel}</span>
              </FormLabel>
              {tooltip && <InfoTooltip text={tooltip} testId={tooltipTestId} />}
            </div>
            {description && <FormDescription>{description}</FormDescription>}
          </div>
          <div className="w-4/6 relative">
            {hasPreview && (
              <OptionMenuImage
                className="absolute top-[0.7em] left-[0.8em] w-6 h-6 rounded-sm"
                src={previewUrl}
                svg={previewSvg}
                alt="Preview of image"
              />
            )}
            <FormControl>
              <Input
                className={cn(hasPreview && "pl-10")}
                unit={unit}
                {...field}
                {...inputProps}
              />
            </FormControl>
            {inputDescription && (
              <FormDescription className="mt-1">
                {inputDescription}
              </FormDescription>
            )}
            <FormMessage className="mt-1" />
          </div>
        </FormItem>
      )}
    />
  )
}
