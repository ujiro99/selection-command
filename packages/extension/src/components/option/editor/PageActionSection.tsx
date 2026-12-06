import { useState, useEffect } from "react"
import { useFieldArray } from "react-hook-form"
import { Disc3 } from "lucide-react"
import { FormLabel, FormDescription } from "@/components/ui/form"
import type { PageAction } from "@/services/pageAction"
import { t as _t } from "@/services/i18n"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)
import { cn, isEmpty, capitalize } from "@/lib/utils"
import { PageActionStep, DeepPartial } from "@/types"

import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import collapsibleCss from "@/components/ui/collapsible.module.css"

import { PAGE_ACTION_OPEN_MODE } from "@/const"
import { TEST_IDS } from "@/testIds"
import { InputField } from "@/components/option/field/InputField"
import { OpenModeToggleField } from "@/components/option/field/OpenModeToggleField"
import { SwitchField } from "@/components/option/field/SwitchField"
import { StepList } from "@/components/pageAction/StepList"
import { InputEditor } from "@/components/pageAction/InputEditor"
import { RemoveDialog } from "@/components/option/RemoveDialog"
import { TypeIcon } from "@/components/pageAction/TypeIcon"
import { UserVariablesField } from "@/components/option/field/UserVariablesField"
import { useAiServiceForUrl } from "@/hooks/option/useAiServiceForUrl"

/** Variable name suggested for prompt templates on AI services. */
const PROMPT_VARIABLE_NAME = "Prompt"

type PageActionSectionProps = {
  form: any
  openRecorder: () => void
}

export const PageActionSection = ({
  form,
  openRecorder,
}: PageActionSectionProps) => {
  const { register, getValues, watch, setValue } = form
  const openMode = watch("pageActionOption.openMode")
  // Starting on an AI service means the steps almost always paste a prompt, so
  // that variable is recommended up front.
  const aiService = useAiServiceForUrl(watch("pageActionOption.startUrl"))

  // When openMode changes to CURRENT_TAB, copy startUrl to pageUrl if pageUrl is empty
  useEffect(() => {
    if (openMode === PAGE_ACTION_OPEN_MODE.CURRENT_TAB) {
      const pageUrl = getValues("pageActionOption.pageUrl")
      if (!pageUrl) {
        setValue(
          "pageActionOption.pageUrl",
          getValues("pageActionOption.startUrl"),
        )
      }
    }
  }, [openMode, getValues, setValue])

  const pageActionArray = useFieldArray({
    name: "pageActionOption.steps",
    control: form.control,
    keyName: "_id",
  })
  const steps = pageActionArray.fields as unknown as PageActionStep[]
  const recDisabled = !getValues("pageActionOption.startUrl")

  // Step values are the templates that expand user variables, so the variables
  // field checks them before a removal or a rename orphans a placeholder.
  const stepTemplates = steps.map(
    (step) => (step.param as Partial<PageAction.Input>).value ?? "",
  )

  // for Editor
  const [editId, setEditId] = useState<string | null>(null)
  const editStep = steps.find((a) => a.id === editId)
  const editorValue = (editStep?.param as PageAction.Input)?.value
  const editorOpen = !isEmpty(editId)

  // for RemoveDialog
  const [removeId, setRemoveId] = useState<string | null>(null)
  const removeStep = steps.find((a) => a.id === removeId)
  const removeOpen = !isEmpty(removeId)
  const hasLabel = !isEmpty(removeStep?.param.label)

  const editAction = (value: string) => {
    if (!editStep) return
    pageActionArray.update(
      steps.findIndex((a) => a.id === editId),
      {
        ...editStep,
        param: {
          ...editStep.param,
          value,
        },
      },
    )
    setEditId(null)
  }

  const removeAction = (id: string | null) => {
    if (id == null) return
    pageActionArray.remove(steps.findIndex((a) => a.id === id))
  }

  const handleChange = (id: string, partial: DeepPartial<PageActionStep>) => {
    const target = steps.find((a) => a.id === id)
    if (target) {
      pageActionArray.update(
        steps.findIndex((a) => a.id === id),
        {
          ...target,
          ...partial,
          param: {
            ...target.param,
            ...partial.param,
          },
        },
      )
    }
  }

  return (
    <>
      <InputField
        control={form.control}
        name="pageActionOption.startUrl"
        formLabel={t("startUrl")}
        tooltip={t("urlPlaceholders_tooltip")}
        tooltipTestId="start-url-placeholders-tooltip"
        inputProps={{
          type: "string",
          ...register("pageActionOption.startUrl", {}),
        }}
        description={
          openMode === PAGE_ACTION_OPEN_MODE.CURRENT_TAB
            ? t("startUrl_desc_currentTab_recorder")
            : t("startUrl_desc")
        }
        previewUrl={getValues("iconUrl")}
      />

      <Collapsible
        className={collapsibleCss.collapsible}
        open={openMode === PAGE_ACTION_OPEN_MODE.CURRENT_TAB}
      >
        <CollapsibleContent className={cn(collapsibleCss.CollapsibleContent)}>
          <InputField
            control={form.control}
            name="pageActionOption.pageUrl"
            formLabel={t("pageUrl")}
            inputProps={{
              type: "string",
              ...register("pageActionOption.pageUrl", {}),
            }}
            description={t("pageUrl_desc")}
          />
        </CollapsibleContent>
      </Collapsible>

      <OpenModeToggleField
        control={form.control}
        name="pageActionOption.openMode"
        formLabel={t("pageAction_openMode")}
        description={t("displayMode_desc")}
        type="pageAction"
      />

      <UserVariablesField
        control={form.control}
        name="pageActionOption.userVariables"
        formLabel={t("userVariables")}
        description={t("userVariables_desc")}
        referencingTemplates={stepTemplates}
        suggestion={
          aiService
            ? {
                name: PROMPT_VARIABLE_NAME,
                recommendedBy: aiService.name,
              }
            : undefined
        }
      />

      <SwitchField
        control={form.control}
        name="pageActionOption.clearFirstInput"
        formLabel={t("clearFirstInput")}
        description={t("clearFirstInput_desc")}
        defaultChecked
      />

      <div className="w-full flex items-center gap-1 pt-4">
        <div className="w-2/6">
          <FormLabel>{t("pageAction_title")}</FormLabel>
          <FormDescription>{t("pageAction_desc")}</FormDescription>
        </div>
        <div className="w-4/6 relative">
          <StepList
            steps={pageActionArray.fields as unknown as PageActionStep[]}
            onClickRemove={setRemoveId}
            onClickEdit={setEditId}
            onChange={handleChange}
          />
          <button
            type="button"
            className={cn(
              "relative left-[50%] translate-x-[-50%] mt-4 px-3 py-1 bg-rose-600 font-mono text-base font-medium text-white inline-flex items-center justify-center gap-0.5 rounded-lg",
              !recDisabled &&
                "group/record transition hover:opacity-80 hover-grow-md",
              recDisabled &&
                "opacity-50 cursor-not-allowed bg-gray-400 dark:bg-gray-500",
            )}
            disabled={recDisabled}
            onClick={openRecorder}
            data-testid={TEST_IDS.recButton}
          >
            <Disc3
              className="stroke-white mr-1.5 group-hover/record:animate-spin-slow"
              size={18}
            />
            <span>REC</span>
          </button>
        </div>
      </div>
      <InputEditor
        open={editorOpen}
        onOpenChange={(o) => !o && setEditId(null)}
        value={editorValue}
        onSubmit={editAction}
        portal={true}
        userVariables={watch("pageActionOption.userVariables")}
      />
      <RemoveDialog
        open={removeOpen}
        onOpenChange={(o) => !o && setRemoveId(null)}
        onRemove={() => removeAction(removeId)}
        portal={true}
      >
        {removeStep && (
          <div>
            <p className="text-base font-medium font-mono flex items-center gap-1.5">
              <TypeIcon
                type={removeStep.param.type}
                className="stroke-gray-700 dark:stroke-gray-300"
                size={20}
              />
              {capitalize(removeStep.param.type)}
            </p>
            {hasLabel && (
              <p className="mt-2 px-3 py-2 rounded-md text-balance whitespace-pre-line text-sm max-h-80 overflow-x-hidden overflow-y-auto bg-gray-100 dark:bg-gray-800">
                <span>{removeStep.param.label}</span>
              </p>
            )}
          </div>
        )}
      </RemoveDialog>
    </>
  )
}
