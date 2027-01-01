import { useEffect, useState, useRef } from "react"
import { Trash2, Check, Paperclip } from "lucide-react"

import {
  Popover,
  PopoverContent,
  PopoverAnchor,
  PopoverArrow,
} from "@/components/ui/popover"
import { EditButton } from "@/components/option/EditButton"
import { Tooltip } from "@/components/Tooltip"
import { TypeIcon } from "@/components/pageAction/TypeIcon"
import { InputField } from "@/components/pageAction/InputField"
import { HoverArea } from "@/components/menu/HoverArea"
import { useZoomCompensation } from "@/hooks/usePageZoom"
import zc from "@/components/zoomCompensation.module.css"

import { cn, capitalize, onHover } from "@/lib/utils"
import { t } from "@/services/i18n"
import { getFilePasteTargetSelector, paramToStr } from "@/services/pageAction"
import type { PageActionStep, DeepPartial } from "@/types"
import type { PageAction } from "@/services/pageAction"
import { PAGE_ACTION_EVENT } from "@/const"

const isInputParam = (
  param: PageAction.Parameter,
): param is PageAction.Input => {
  return param.type === PAGE_ACTION_EVENT.input
}

const isFilePasteParam = (
  param: PageAction.Parameter,
): param is PageAction.FilePaste => {
  return param.type === PAGE_ACTION_EVENT.filePaste
}

const isKeyboardParam = (
  param: PageAction.Parameter,
): param is PageAction.Keyboard => {
  return param.type === PAGE_ACTION_EVENT.keyboard
}

const isScrollParam = (
  param: PageAction.Parameter,
): param is PageAction.Scroll => {
  return param.type === PAGE_ACTION_EVENT.scroll
}

export type StepDraft = {
  delayMs: number
  label: string
}

type Props = {
  step: PageActionStep
  className?: string
  currentId: string | undefined
  failedId: string | undefined
  failedMessage: string | undefined
  onClickRemove: (id: string) => void
  onClickEdit: (id: string) => void
  onConvertToFilePaste?: (id: string, draft: StepDraft) => void
  onChange: (id: string, partial: DeepPartial<PageActionStep>) => void
  testId?: string
}

export function PageActionItem(props: Props): JSX.Element {
  const { step, currentId, failedId, failedMessage, testId } = props
  const [isOpen, setIsOpen] = useState(false)
  const [shouldRender, setShouldRender] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const anchorRef = useRef<HTMLLIElement>(null)
  const labelInputRef = useRef<HTMLInputElement>(null)
  const delayInputRef = useRef<HTMLInputElement>(null)
  const isFailed = failedId === step.id
  const zoomCompensation = useZoomCompensation()

  const param = step.param
  const isInput = isInputParam(param)
  const isFilePaste = isFilePasteParam(param)
  const isKey = isKeyboardParam(param)
  const isScroll = isScrollParam(param)
  const canConvertToFilePaste =
    props.onConvertToFilePaste != null &&
    getFilePasteTargetSelector(param) != null

  const contentRef = useRef<HTMLDivElement | null>(null)

  const readDraft = (): StepDraft => {
    let delayMs = parseInt(delayInputRef.current?.value ?? "0", 10)
    isNaN(delayMs) && (delayMs = 0)
    const label = labelInputRef.current?.value ?? ""
    return { delayMs, label }
  }

  const onHoverTrigger = (hover: boolean) => {
    if (isEditing && !hover) return
    setIsOpen(hover)
  }

  const handlePointerDownOutside = () => {
    handleClickEditFinish()
    setIsOpen(false)
  }

  const handleClickEdit = () => {
    setIsEditing(true)
  }

  const handleClickEditFinish = () => {
    const { delayMs, label } = readDraft()
    props.onChange(step.id, { delayMs, param: { label } })
    setIsEditing(false)
  }

  const handleEditInputValue = () => {
    if (!isEditing || (!isInput && !isFilePaste)) return
    props.onClickEdit(step.id)
  }

  const handleConvertToFilePaste = () => {
    if (!props.onConvertToFilePaste || !canConvertToFilePaste) return
    const draft = readDraft()
    setIsEditing(false)
    setIsOpen(false)
    props.onConvertToFilePaste(step.id, draft)
  }

  const handleClickRemove = () => {
    setIsOpen(false)
    props.onClickRemove(step.id)
  }

  useEffect(() => {
    let timer: NodeJS.Timeout
    if (isOpen) {
      timer = setTimeout(() => {
        setShouldRender(true)
      }, 100)
    } else {
      setShouldRender(false)
    }
    return () => clearTimeout(timer)
  }, [isOpen])

  return (
    <li
      className={cn(
        "h-6 flex-1 flex items-center justify-center pointer-events-auto group relative",
        props.className,
      )}
      ref={anchorRef}
      {...onHover(onHoverTrigger, true)}
      data-testid={testId}
    >
      {/* List icon */}
      <div
        className={cn(
          "transition relative group-hover:scale-150 p-1 rounded-full",
          currentId === step.id ? "bg-sky-200 dark:bg-sky-800" : "",
          isFailed ? "bg-red-200 dark:bg-red-900" : "",
        )}
      >
        <TypeIcon
          type={step.param.type}
          className="size-3.5 stroke-gray-700 dark:stroke-gray-300"
        />
      </div>

      {/* Detail Popover */}
      <Popover open={isOpen}>
        <PopoverAnchor virtualRef={anchorRef} />
        {shouldRender && (
          <PopoverContent
            className={cn(
              "border bg-white dark:bg-popover dark:[--sc-input-bg:hsl(220_18%_21%)] px-3 pt-4 pb-2 min-w-56 max-w-80 text-gray-600 dark:text-gray-400",
              zc.border,
              zc.rounded,
              zc.shadowXl,
            )}
            side={"top"}
            sideOffset={4 * zoomCompensation}
            arrowPadding={-1}
            ref={contentRef}
            onPointerDownOutside={handlePointerDownOutside}
          >
            <p className="text-sm font-semibold font-mono flex items-center gap-1.5">
              <TypeIcon
                type={step.param.type}
                className="size-3.5 stroke-gray-700 dark:stroke-gray-300"
              />
              {capitalize(step.param.type)}
            </p>

            {isFailed && (
              <p className="text-sm text-red-600 dark:text-red-400">
                {failedMessage}
              </p>
            )}

            <div className="mt-4 space-y-2">
              <div className="flex items-center gap-1">
                <InputField
                  label={t("Option_pageAction_label")}
                  type="text"
                  defaultValue={step.param.label}
                  ref={labelInputRef}
                  className="flex-1"
                  isEditing={isEditing}
                  inputProps={{
                    placeholder: "e.g. Submit",
                  }}
                />
              </div>

              {(isInput || isFilePaste || isScroll || isKey) && (
                <div className="flex items-center gap-1">
                  <label className="w-1/3 text-xs">
                    {t("Option_pageAction_value")}
                  </label>
                  <pre
                    className={cn(
                      "w-2/3 max-h-32 truncate text-xs p-2 bg-gray-100 dark:bg-(--sc-input-bg,var(--color-gray-800)) font-mono rounded-sm whitespace-pre-line",
                      (isInput || isFilePaste) &&
                        isEditing && [
                          "border border-gray-300 dark:border-gray-700 shadow-sm cursor-pointer",
                          zc.border,
                        ],
                    )}
                    onClick={handleEditInputValue}
                  >
                    {paramToStr(param)}
                  </pre>
                </div>
              )}

              <div>
                <InputField
                  label={t("Option_pageAction_delay")}
                  unit={"ms"}
                  type="number"
                  defaultValue={step.delayMs}
                  ref={delayInputRef}
                  isEditing={isEditing}
                  inputProps={{
                    min: 0,
                    max: 10000,
                    step: 10,
                    placeholder: "e.g. 100",
                  }}
                />
              </div>

              {isEditing && canConvertToFilePaste && (
                <button
                  type="button"
                  className="w-full mt-1 px-2 py-1 text-xs font-medium rounded-sm border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 inline-flex items-center justify-center gap-1.5"
                  onClick={handleConvertToFilePaste}
                  data-testid="page-action-convert-to-file-paste"
                >
                  <Paperclip className="size-3.5" />
                  {t("PageAction_Item_convertToFilePaste")}
                </button>
              )}
            </div>

            <div className="flex justify-end gap-0.5 mt-2">
              {!isEditing ? (
                <EditButton onClick={handleClickEdit} classNameIcon="size-4" />
              ) : (
                <button
                  className={cn(
                    "outline-gray-200 dark:outline-gray-800 p-2 rounded-md transition hover:bg-gray-200 dark:hover:bg-gray-700 hover:scale-125 group/edit-button",
                  )}
                  onClick={handleClickEditFinish}
                >
                  <Check className="size-4 stroke-gray-500 dark:stroke-gray-400" />
                </button>
              )}

              <RemoveButton onClick={handleClickRemove} />
            </div>
            <PopoverArrow
              className="fill-white dark:fill-popover -mt-px"
              width={10 * zoomCompensation}
              height={6 * zoomCompensation}
            />
            {/* Unmount while closing so the bridge does not capture the
                pointer during the exit animation. */}
            {isOpen && (
              <HoverArea
                anchorRef={anchorRef}
                contentRef={contentRef}
                isHorizontal={true}
              />
            )}
          </PopoverContent>
        )}
      </Popover>
    </li>
  )
}

type RemoveButtonProps = {
  onClick: () => void
}

const RemoveButton = ({ onClick }: RemoveButtonProps) => {
  const buttonRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        type="button"
        className={
          "outline-gray-200 dark:outline-gray-800 p-2 rounded-md transition hover:bg-red-100 dark:hover:bg-red-900/40 hover:scale-125 group/remove-button"
        }
        onClick={onClick}
        ref={buttonRef}
      >
        <Trash2 className="size-4 stroke-gray-500 dark:stroke-gray-400 group-hover/remove-button:stroke-red-500" />
      </button>
      <Tooltip
        positionElm={buttonRef.current}
        text={t("Option_remove_tooltip")}
      />
    </>
  )
}
