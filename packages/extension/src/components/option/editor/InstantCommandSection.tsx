import { useMemo } from "react"
import { useWatch } from "react-hook-form"
import { Zap } from "lucide-react"
import {
  SelectField,
  type SelectOptionType,
} from "@/components/option/field/SelectField"
import { SwitchField } from "@/components/option/field/SwitchField"
import { toCommandOptions } from "@/components/option/field/commandOptions"
import { t as _t } from "@/services/i18n"
import { NO_MODIFIER_KEY } from "@/const"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

type InstantCommandSectionProps = {
  control: any
  keyboardOptions: SelectOptionType[]
}

export function InstantCommandSection({
  control,
  keyboardOptions,
}: InstantCommandSectionProps) {
  const enabled = useWatch({
    control,
    name: "instantCommand.enabled",
    defaultValue: false,
  })
  const commands = useWatch({ control, name: "commands", defaultValue: [] })
  const folders = useWatch({ control, name: "folders", defaultValue: [] })

  const commandOptions = useMemo(
    () => toCommandOptions(commands, folders),
    [commands, folders],
  )
  const modifierKeyOptions = [
    { name: t("instantCommandModifierKey_none"), value: NO_MODIFIER_KEY },
    ...keyboardOptions,
  ]

  return (
    <>
      <h3 className="text-xl font-semibold flex items-center">
        <Zap size={22} className="mr-2 stroke-gray-600 dark:stroke-gray-400" />
        {t("instantCommand")}
      </h3>
      <p className="text-base">{t("instantCommand_desc")}</p>
      <SwitchField
        control={control}
        name="instantCommand.enabled"
        formLabel={t("instantCommandEnabled")}
        description={t("instantCommandEnabled_desc")}
      />
      {enabled && (
        <>
          <SelectField
            control={control}
            name="instantCommand.commandId"
            formLabel={t("instantCommandId")}
            description={t("instantCommandId_desc")}
            placeholder={t("instantCommandId_placeholder")}
            options={commandOptions}
          />
          <SelectField
            control={control}
            name="instantCommand.modifierKey"
            formLabel={t("instantCommandModifierKey")}
            description={t("instantCommandModifierKey_desc")}
            placeholder={t("instantCommandModifierKey_placeholder")}
            options={modifierKeyOptions}
          />
        </>
      )}
    </>
  )
}
