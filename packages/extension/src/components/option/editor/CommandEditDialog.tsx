import { useState, useEffect, useRef, useMemo } from "react"
import {
  useForm,
  useFieldArray,
  useWatch,
  type FieldErrors,
} from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Plus,
  Trash2,
  Save,
  SquareTerminal,
  ChevronsUpDown,
  ChevronsDownUp,
  CloudUpload,
} from "lucide-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogPortal,
} from "@/components/ui/dialog"

import {
  FormControl,
  FormMessage,
  FormField,
  FormItem,
  FormLabel,
  FormDescription,
} from "@/components/ui/form"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

import { Input } from "@/components/ui/input"
import { Form } from "@/components/ui/form"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { InputField } from "@/components/option/field/InputField"
import { InfoTooltip } from "@/components/option/field/InfoTooltip"
import { IconField } from "@/components/option/field/IconField"
import { SelectField } from "@/components/option/field/SelectField"
import { SwitchField } from "@/components/option/field/SwitchField"
import { TextareaField } from "@/components/option/field/TextareaField"
import { OpenModeToggleField } from "@/components/option/field/OpenModeToggleField"
import { PageActionSection } from "@/components/option/editor/PageActionSection"
import { AiPromptSection } from "@/components/option/editor/AiPromptSection"
import { HoverCardSection } from "@/components/option/editor/HoverCardSection"
import { HOVER_CARD_SYSTEM_LANGUAGE } from "@/services/hoverCard/language"
import { CURRENCY_SYSTEM } from "@/services/currency/currencies"
import { PageActionHelp } from "@/components/help/PageActionHelp"
import { CommandType } from "@/components/option/editor/CommandType"
import { SearchUrlAssistButton } from "@/components/option/editor/SearchUrlAssistButton"
import { SearchUrlAssistDialog } from "@/components/option/editor/SearchUrlAssistDialog"
import { hasCommandChanged } from "@/components/option/editor/commandChangedDetector"
import { OptionMenuImage } from "@/components/option/OptionMenuImage"
import { Tooltip } from "@/components/Tooltip"
import { PageActionStep } from "@/types/schema"
import { TEST_IDS } from "@/testIds"

import {
  OPEN_MODE,
  SPACE_ENCODING,
  POPUP_OPTION,
  COPY_OPTION,
  ROOT_FOLDER,
  PAGE_ACTION_OPEN_MODE,
  ICON_NOT_FOUND,
  SCREEN,
  COMMAND_TYPE,
  COMMAND_TYPE_OPEN_MODES_MAP,
  WINDOW_STATE,
  COMMAND_SOURCE_TYPE,
  COMMAND_SOURCE_ID,
  LINK_POPUP_ICON_URL,
} from "@/const"

import { FaviconEvent } from "@/context/faviconContext"
import { FaviconContextProvider } from "@/providers/faviconContextProvider"
import { useFavicon } from "@/hooks/option/useFavicon"
import { usePrevious } from "@/hooks/usePrevious"

import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import { getScreenSize } from "@/services/screen"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import {
  beginCommandDialog,
  endCommandDialog,
  markCommandDialogAssistUsed,
  sendCommandSaveError,
  type CloseReason,
} from "@/services/optionScreenAnalytics"

import { isEmpty, e2a, cn, generateId } from "@/lib/utils"
import {
  isSearchCommand,
  isPageActionCommand,
  isLinkPopupCommand,
  isSearchOpenMode,
} from "@/lib/commandGuards"
import { parseGeminiUrl } from "@/lib/url"
import { t as _t } from "@/services/i18n"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

import { SEARCH_OPEN_MODE } from "@shared/constants/open-mode"

import {
  commandSchema,
  CommandSchemaType,
  HOVER_CARD_DEFAULT_ICON_URL,
  CURRENCY_DEFAULT_ICON_URL,
  TEXT_STYLE_DEFAULT_ICON_URL,
  COPY_DEFAULT_ICON_URL,
} from "@/types/schema"
import type {
  SelectionCommand,
  CommandFolder,
  PageActionRecordingData,
} from "@/types"

import css from "./CommandEditDialog.module.css"
import collapsibleCss from "@/components/ui/collapsible.module.css"
import { calcLevel } from "@/services/option/commandTree"

const EmptyFolder = {
  id: ROOT_FOLDER,
  title: t("Command_rootFolder"),
} as CommandFolder

// Defaults of the options added to the Link Popup command later. Also used to
// fill them in when editing a command created before they were added.
const LINK_POPUP_OPTION_DEFAULTS = {
  windowState: WINDOW_STATE.NORMAL,
  linkPopupOption: {
    openMode: OPEN_MODE.POPUP as (typeof SEARCH_OPEN_MODE)[number],
    openModeSecondary: OPEN_MODE.TAB as (typeof SEARCH_OPEN_MODE)[number],
  },
}

// Defaults of the HOVER_CARD command types, which share the open mode.
const TRANSLATE_DEFAULTS = {
  title: "Translate",
  iconUrl: HOVER_CARD_DEFAULT_ICON_URL,
  hoverCardOption: {
    provider: "translate" as const,
    targetLanguage: HOVER_CARD_SYSTEM_LANGUAGE,
    // Sends the word to Wiktionary; the user turns it on (opt-in).
    wordLookup: false,
  },
}

const CURRENCY_DEFAULTS = {
  title: "Currency",
  iconUrl: CURRENCY_DEFAULT_ICON_URL,
  hoverCardOption: {
    provider: "currency" as const,
    targetCurrency: CURRENCY_SYSTEM,
  },
  // The result is short: a smaller window than for a translation.
  popupOption: { width: 300, height: 220 },
}

const getDefault = (
  openMode: OPEN_MODE,
  base?: CommandSchemaType,
  preOpenMode?: OPEN_MODE,
  // Tells the HOVER_CARD commands apart, which share the open mode.
  type?: COMMAND_TYPE,
) => {
  const sourceDefaults = isEmpty(base?.id)
    ? {
        sourceType: base?.sourceType ?? COMMAND_SOURCE_TYPE.SELF_CREATED,
        sourceId: base?.sourceId ?? COMMAND_SOURCE_ID.SELF_CREATED,
        excludeFromGlobalIconColor: base?.excludeFromGlobalIconColor ?? false,
      }
    : {
        sourceType: base?.sourceType,
        sourceId: base?.sourceId,
        excludeFromGlobalIconColor: base?.excludeFromGlobalIconColor ?? false,
      }

  if (isSearchOpenMode(openMode)) {
    if (isSearchOpenMode(preOpenMode)) {
      // Staying in search mode: add default windowState when switching to WINDOW
      if (
        openMode === OPEN_MODE.WINDOW &&
        isSearchCommand(base) &&
        base.windowState == null
      ) {
        return { ...base, ...sourceDefaults, windowState: WINDOW_STATE.NORMAL }
      }
      return { ...base, ...sourceDefaults }
    }

    // Switching from non-search mode (e.g. PAGE_ACTION) to search mode
    let searchUrl = ""
    if (base && isPageActionCommand(base) && base.pageActionOption.startUrl) {
      searchUrl = base.pageActionOption.startUrl
    }

    return {
      ...base,
      ...sourceDefaults,
      searchUrl,
      openMode: OPEN_MODE.POPUP as const,
      openModeSecondary: OPEN_MODE.TAB as const,
      spaceEncoding: SPACE_ENCODING.PLUS,
      parentFolderId: ROOT_FOLDER,
      popupOption: {
        width: POPUP_OPTION.width,
        height: POPUP_OPTION.height,
      },
      // Set default windowState when the target mode is WINDOW
      ...(openMode === OPEN_MODE.WINDOW
        ? { windowState: WINDOW_STATE.NORMAL }
        : {}),
    }
  }
  if (openMode === OPEN_MODE.API) {
    return {
      ...base,
      ...sourceDefaults,
      openMode: OPEN_MODE.API as const,
      fetchOptions: "",
      variables: [],
      parentFolderId: ROOT_FOLDER,
    }
  }
  if (openMode === OPEN_MODE.PAGE_ACTION) {
    let startUrl = ""
    if (base && (base as any).searchUrl) {
      startUrl = (base as any).searchUrl
    }
    return {
      ...base,
      ...sourceDefaults,
      openMode: OPEN_MODE.PAGE_ACTION as const,
      parentFolderId: ROOT_FOLDER,
      popupOption: {
        width: POPUP_OPTION.width + 100,
        height: POPUP_OPTION.height + 50,
      },
      pageActionOption: {
        startUrl,
        pageUrl: "",
        openMode: PAGE_ACTION_OPEN_MODE.POPUP,
        steps: [],
        userVariables: [],
        clearFirstInput: true,
      },
    }
  }
  if (openMode === OPEN_MODE.LINK_POPUP) {
    return {
      ...base,
      ...sourceDefaults,
      title: "Open Links",
      iconUrl: LINK_POPUP_ICON_URL,
      openMode: OPEN_MODE.LINK_POPUP as const,
      parentFolderId: ROOT_FOLDER,
      popupOption: {
        width: POPUP_OPTION.width,
        height: POPUP_OPTION.height,
      },
      ...LINK_POPUP_OPTION_DEFAULTS,
    }
  }
  if (openMode === OPEN_MODE.COPY) {
    return {
      ...base,
      ...sourceDefaults,
      title: "Copy text",
      iconUrl: COPY_DEFAULT_ICON_URL,
      openMode: OPEN_MODE.COPY as const,
      copyOption: COPY_OPTION.DEFAULT,
      showCopiedMessage: true,
      parentFolderId: ROOT_FOLDER,
    }
  }
  if (openMode === OPEN_MODE.GET_TEXT_STYLES) {
    return {
      ...base,
      ...sourceDefaults,
      title: "Get Text Styles",
      iconUrl: TEXT_STYLE_DEFAULT_ICON_URL,
      openMode: OPEN_MODE.GET_TEXT_STYLES as const,
      parentFolderId: ROOT_FOLDER,
    }
  }
  if (openMode === OPEN_MODE.HOVER_CARD) {
    return {
      ...base,
      ...sourceDefaults,
      ...(type === COMMAND_TYPE.CURRENCY
        ? CURRENCY_DEFAULTS
        : TRANSLATE_DEFAULTS),
      openMode: OPEN_MODE.HOVER_CARD as const,
      parentFolderId: ROOT_FOLDER,
    }
  }
  if (openMode === OPEN_MODE.AI_PROMPT) {
    return {
      ...base,
      ...sourceDefaults,
      openMode: OPEN_MODE.AI_PROMPT as const,
      parentFolderId: ROOT_FOLDER,
      popupOption: {
        width: POPUP_OPTION.width + 100,
        height: POPUP_OPTION.height + 50,
      },
      aiPromptOption: {
        serviceId: "chatgpt",
        prompt: "",
        openMode: OPEN_MODE.POPUP as (typeof SEARCH_OPEN_MODE)[number],
      },
    } as CommandSchemaType
  }
}

const DEFAULT_MODE = OPEN_MODE.POPUP

// Get default open mode for the selected type
const typeToOpenMode = (type: COMMAND_TYPE) => {
  const modes = COMMAND_TYPE_OPEN_MODES_MAP[type]
  return modes?.[0] ?? DEFAULT_MODE
}

// An error of react-hook-form, as opposed to an object of nested fields,
// which may well have a field named "type".
const isFieldError = (node: Record<string, unknown>): boolean =>
  typeof node.type === "string" && ("message" in node || "ref" in node)

/**
 * The first invalid field of the form, as a path with list indexes replaced
 * by "*" (e.g. "variables.*.name"), and the kind of its error.
 */
const findFirstError = (
  errors: unknown,
  path: string[] = [],
): { field: string; reason: string } | null => {
  if (errors == null || typeof errors !== "object") return null
  const node = errors as Record<string, unknown>
  if (path.length > 0 && isFieldError(node)) {
    return { field: path.join("."), reason: node.type as string }
  }
  for (const [key, value] of Object.entries(node)) {
    const segment = /^\d+$/.test(key) ? "*" : key
    const found = findFirstError(value, [...path, segment])
    if (found) return found
  }
  return null
}

// The icon is left out: the form fills it in by itself from the URL, or
// with the AI service's icon.
type MainFields = {
  title?: unknown
  searchUrl?: unknown
  aiPromptOption?: { prompt?: unknown }
  pageActionOption?: { startUrl?: unknown }
}

const mainFieldsOf = (values: unknown): unknown[] => {
  const v = (values ?? {}) as MainFields
  return [
    v.title,
    v.searchUrl,
    v.aiPromptOption?.prompt,
    v.pageActionOption?.startUrl,
  ]
}

/**
 * How many of the main fields the user filled, sent when the dialog is
 * abandoned. Values the form presets for the command type do not count.
 */
const countFilledFields = (values: unknown, initialValues: unknown): number => {
  const initial = mainFieldsOf(initialValues)
  return mainFieldsOf(values).filter(
    (value, i) =>
      typeof value === "string" && value.trim() !== "" && value !== initial[i],
  ).length
}

type OpenModeFromType = Exclude<
  ReturnType<typeof typeToOpenMode>,
  OPEN_MODE.OPTION | OPEN_MODE.LINK_POPUP
>

type CommandEditDialogProps = {
  mode: "new" | "edit" | "hubEdit"
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (command: SelectionCommand) => void
  // Saves the command and pushes it to the Hub ("update & share")
  onSubmitAndShare?: (command: SelectionCommand) => void
  folders: CommandFolder[]
  initialCommand?: SelectionCommand
  selectedType: COMMAND_TYPE
  onTypeClick: () => void
  isShared?: boolean
}

export const CommandEditDialog = (param: CommandEditDialogProps) => {
  return (
    <FaviconContextProvider>
      <CommandEditDialogInner {...param} />
    </FaviconContextProvider>
  )
}

const CommandEditDialogInner = ({
  mode,
  open,
  onOpenChange,
  onSubmit,
  onSubmitAndShare,
  folders,
  initialCommand,
  selectedType,
  onTypeClick,
  isShared,
}: CommandEditDialogProps) => {
  const [initialized, setInitialized] = useState(false)
  const [assistDialogOpen, setAssistDialogOpen] = useState(false)
  const commandTypeRef = useRef(null)

  const initialOpenMode = useMemo(
    () => typeToOpenMode(selectedType),
    [selectedType],
  )

  const InitialValues = useMemo(
    () =>
      getDefault(
        initialOpenMode,
        {
          id: "",
          title: "",
        } as CommandSchemaType,
        undefined,
        selectedType,
      ),
    [initialOpenMode, selectedType],
  )

  const form = useForm<CommandSchemaType>({
    resolver: zodResolver(commandSchema),
    mode: "onChange",
    defaultValues: InitialValues,
  })
  const { register, reset, getValues, setValue, clearErrors } = form
  const { setIconUrlSrc, subscribe } = useFavicon()

  const isNew = mode === "new"
  const isEdit = mode === "edit" || mode === "hubEdit"
  const isHubEdit = mode === "hubEdit"

  // How the dialog is being closed, reported with the dialog session.
  const closeByRef = useRef<CloseReason>("other")

  // Analytics of the dialog session, from opening to closing.
  useEffect(() => {
    if (!open) return
    closeByRef.current = "other"
    beginCommandDialog(selectedType, isNew)
    return () => {
      endCommandDialog(
        closeByRef.current,
        countFilledFields(getValues(), InitialValues),
      )
    }
    // Only opening and closing the dialog starts and ends a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Reports a save stopped by the validation: the first invalid field and
  // the kind of error, never the value.
  const onInvalid = (errors: FieldErrors<CommandSchemaType>) => {
    console.error(errors)
    const first = findFirstError(errors)
    if (first) sendCommandSaveError(selectedType, first.field, first.reason)
  }

  // Process form data before submit: apply coercions and clean up unused fields.
  const processFormData = (data: CommandSchemaType): CommandSchemaType => {
    const d = { ...data }
    if (isEmpty(d.id)) d.id = generateId()
    if (d.parentFolderId === ROOT_FOLDER) {
      d.parentFolderId = undefined
    }
    if (isSearchCommand(d)) {
      if (d.popupOption != null) {
        d.popupOption = {
          width: Number(d.popupOption.width),
          height: Number(d.popupOption.height),
        }
      }
      if (d.openMode !== OPEN_MODE.WINDOW) {
        delete d.windowState
      }
    }
    return d
  }

  const variableArray = useFieldArray({
    name: "variables",
    control: form.control,
    keyName: "_id",
  })

  const openMode = useWatch({
    control: form.control,
    name: "openMode",
    defaultValue: initialOpenMode as OpenModeFromType,
  })
  const preOpenMode = usePrevious(openMode)

  const searchUrl = useWatch({
    control: form.control,
    name: "searchUrl",
    defaultValue: "",
  })

  const startUrl = useWatch({
    control: form.control,
    name: "pageActionOption.startUrl",
    defaultValue: "",
  })

  const pageUrl = useWatch({
    control: form.control,
    name: "pageActionOption.pageUrl",
    defaultValue: "",
  })

  const iconUrl = useWatch({
    control: form.control,
    name: "iconUrl",
    defaultValue: "",
  })

  const pageActionOption = useWatch({
    control: form.control,
    name: "pageActionOption",
  })

  const linkPopupOpenMode = useWatch({
    control: form.control,
    name: "linkPopupOption.openMode",
  })

  const linkPopupOpenModeSecondary = useWatch({
    control: form.control,
    name: "linkPopupOption.openModeSecondary",
  })

  const aiPromptPrompt = useWatch({
    control: form.control,
    name: "aiPromptOption.prompt",
    defaultValue: "",
  })

  const iconUrlSrc = searchUrl || startUrl

  const openPageActionRecorder = async () => {
    await Storage.set<PageActionRecordingData>(
      SESSION_STORAGE_KEY.PA_RECORDING,
      {
        startUrl,
        pageUrl,
        openMode: getValues("pageActionOption.openMode"),
        size: getValues("popupOption") ?? POPUP_OPTION,
        steps: getValues("pageActionOption.steps"),
        userVariables: getValues("pageActionOption.userVariables"),
        clearFirstInput: getValues("pageActionOption.clearFirstInput"),
      },
    )
    await Ipc.send(ServiceWorkerCommand.startPageActionRecorder, {
      startUrl,
      openMode: getValues("pageActionOption.openMode"),
      size: getValues("popupOption") ?? POPUP_OPTION,
      screen: await getScreenSize(),
    })
    sendEvent(
      ANALYTICS_EVENTS.OPEN_DIALOG,
      {
        event_label: "pageAction_recorder",
      },
      SCREEN.OPTION,
    )
  }

  useEffect(() => {
    if (initialCommand != null) {
      // edit mode
      if (isEmpty(initialCommand.parentFolderId)) {
        initialCommand.parentFolderId = ROOT_FOLDER
      }
      if (isLinkPopupCommand(initialCommand)) {
        reset({
          ...LINK_POPUP_OPTION_DEFAULTS,
          ...initialCommand,
          linkPopupOption: {
            ...LINK_POPUP_OPTION_DEFAULTS.linkPopupOption,
            ...initialCommand.linkPopupOption,
          },
        } as CommandSchemaType)
        return
      }
      reset((initialCommand as any) ?? InitialValues)
    } else {
      // new mode
      reset(InitialValues)
    }
  }, [initialCommand, InitialValues, reset])

  useEffect(() => {
    if (openMode === preOpenMode) return
    if (openMode === initialCommand?.openMode) return
    // Update initial values when the open mode changes,
    // but only when the openMode has changed
    reset(getDefault(openMode, getValues(), preOpenMode, selectedType))
  }, [
    initialCommand?.openMode,
    preOpenMode,
    openMode,
    reset,
    getValues,
    selectedType,
  ])

  useEffect(() => {
    if (!initialized) return
    if (!isEmpty(iconUrl)) return // already set
    setIconUrlSrc(iconUrlSrc)
  }, [initialized, iconUrl, iconUrlSrc, setIconUrlSrc])

  useEffect(() => {
    if (!open) setIconUrlSrc("")
    setTimeout(() => {
      setInitialized(open)
    }, 100)
  }, [open, setIconUrlSrc])

  useEffect(() => {
    return Storage.addListener<PageActionRecordingData>(
      SESSION_STORAGE_KEY.PA_RECORDING,
      ({ size, steps }) => {
        if (steps == null) return
        setValue("popupOption", size)
        setValue("pageActionOption.steps", steps as PageActionStep[])
      },
    )
  }, [setValue])

  useEffect(() => {
    const sub = (e: any) => {
      if (e.type === FaviconEvent.FAIL) {
        setValue("iconUrl", ICON_NOT_FOUND)
      } else {
        setValue("iconUrl", e.detail.faviconUrl)
      }
      clearErrors("iconUrl")
    }
    const unsubscribe = [
      subscribe(FaviconEvent.START, sub),
      subscribe(FaviconEvent.SUCCESS, sub),
      subscribe(FaviconEvent.FAIL, sub),
    ]
    return () => {
      unsubscribe.forEach((unsub) => unsub())
    }
  }, [])

  useEffect(() => {
    if (!initialized) return
    if (!isEdit) return
    if (!initialCommand) return
    if (initialCommand.sourceType === COMMAND_SOURCE_TYPE.SELF_CREATED) return
    if (getValues("sourceType") === COMMAND_SOURCE_TYPE.SELF_UPDATED) return

    const changed = hasCommandChanged(
      initialCommand,
      searchUrl,
      pageActionOption,
      aiPromptPrompt,
    )

    if (changed) {
      setValue("sourceType", COMMAND_SOURCE_TYPE.SELF_UPDATED)
      setValue("sourceId", COMMAND_SOURCE_ID.SELF_UPDATED)
    }
  }, [
    initialized,
    isEdit,
    searchUrl,
    pageActionOption,
    aiPromptPrompt,
    initialCommand,
    getValues,
    setValue,
  ])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogContent
          className={cn(
            "max-w-3xl pr-2",
            selectedType === COMMAND_TYPE.PAGE_ACTION && "max-w-4xl",
          )}
          onEscapeKeyDown={() => (closeByRef.current = "escape")}
          onInteractOutside={() => (closeByRef.current = "outside")}
        >
          <DialogHeader className="relative">
            <DialogTitle>
              <SquareTerminal />
              {isNew ? t("Command_new") : t("Command_edit")}
            </DialogTitle>
            {openMode === OPEN_MODE.PAGE_ACTION && (
              <PageActionHelp className="absolute -top-4 right-2" />
            )}
          </DialogHeader>
          <DialogDescription>{t("Command_input")}</DialogDescription>

          <Form {...form}>
            <ScrollArea className="max-h-[70dvh]" viewportClassName="pr-4">
              <div id="CommandEditForm" className="space-y-3">
                <FormItem className="flex items-start gap-2">
                  <div className="w-2/6">
                    <FormLabel>{t("commandType")}</FormLabel>
                  </div>
                  <div className="w-4/6 relative">
                    <CommandType
                      type={selectedType}
                      onClick={() => {
                        closeByRef.current = "change_type"
                        onTypeClick()
                      }}
                      compact={true}
                      disabled={isEdit}
                      ref={commandTypeRef}
                    />
                    {isEdit && (
                      <Tooltip
                        text={t("commandType_on_edit")}
                        positionElm={commandTypeRef.current}
                      />
                    )}
                  </div>
                </FormItem>

                <InputField
                  control={form.control}
                  name="title"
                  formLabel={t("title")}
                  description={t("title_desc")}
                  inputProps={{
                    type: "string",
                  }}
                />

                {(isSearchOpenMode(openMode) || openMode === OPEN_MODE.API) && (
                  <FormField
                    control={form.control}
                    name="searchUrl"
                    render={({ field }) => (
                      <FormItem className="flex items-center gap-2">
                        <div className="w-2/6">
                          <div className="flex items-center gap-1 mr-1">
                            <FormLabel>
                              <span>{t("searchUrl")}</span>
                            </FormLabel>
                            <InfoTooltip
                              text={t("urlPlaceholders_tooltip")}
                              testId="search-url-placeholders-tooltip"
                            />
                          </div>
                          <FormDescription>
                            {openMode === OPEN_MODE.API
                              ? t("searchUrl_desc_api")
                              : t("searchUrl_desc")}
                          </FormDescription>
                        </div>
                        <div className="w-4/6 relative">
                          <div className="flex-1 relative">
                            {!isEmpty(getValues("iconUrl")) && (
                              <OptionMenuImage
                                className="absolute top-[0.7em] left-[0.8em] w-6 h-6 rounded-sm"
                                src={getValues("iconUrl")}
                                alt="Preview of image"
                              />
                            )}
                            <FormControl>
                              <Input
                                className={cn(
                                  !isEmpty(getValues("iconUrl")) && "pl-10",
                                )}
                                inputClassName={cn(
                                  !isEmpty(searchUrl) && "pr-11",
                                )}
                                type="string"
                                {...field}
                                {...register("searchUrl", {})}
                                onBlur={(e) => {
                                  // Validation already accepts the markdown
                                  // form via the schema; this only updates
                                  // the displayed value.
                                  const value = e.target.value
                                  const parsedUrl = parseGeminiUrl(value)
                                  if (parsedUrl !== value) {
                                    setValue("searchUrl", parsedUrl)
                                  }
                                  field.onBlur()
                                }}
                              />
                            </FormControl>
                          </div>
                          {isSearchOpenMode(openMode) && (
                            <SearchUrlAssistButton
                              onClick={() => {
                                setAssistDialogOpen(true)
                                markCommandDialogAssistUsed()
                                sendEvent(
                                  ANALYTICS_EVENTS.OPEN_DIALOG,
                                  {
                                    event_label: "search_url_assist",
                                  },
                                  SCREEN.OPTION,
                                )
                              }}
                              disabled={false}
                              className="absolute top-1.5 right-1.5"
                              compact={!isEmpty(searchUrl)}
                            />
                          )}
                          <FormMessage className="mt-1" />
                        </div>
                      </FormItem>
                    )}
                  />
                )}

                {selectedType === COMMAND_TYPE.SEARCH && (
                  <OpenModeToggleField
                    control={form.control}
                    name="openMode"
                    formLabel={t("displayMode")}
                    type="search"
                    description={t("displayMode_desc")}
                  />
                )}

                {isSearchOpenMode(openMode) && (
                  <SelectField
                    control={form.control}
                    name="openModeSecondary"
                    formLabel={t("openModeSecondary")}
                    description={t("openModeSecondary_desc")}
                    options={SEARCH_OPEN_MODE.map((mode) => ({
                      name: t(`openMode_${mode}`),
                      value: mode,
                    }))}
                  />
                )}

                {openMode === OPEN_MODE.PAGE_ACTION && (
                  <PageActionSection
                    form={form}
                    openRecorder={openPageActionRecorder}
                  />
                )}

                {openMode === OPEN_MODE.AI_PROMPT && (
                  <AiPromptSection form={form} />
                )}

                {openMode === OPEN_MODE.API && (
                  <>
                    <TextareaField
                      control={form.control}
                      name="fetchOptions"
                      formLabel={t("fetchOptions")}
                      className="font-mono text-xs sm:text-xs lg:text-sm"
                    />
                    <FormField
                      control={form.control}
                      name="variables"
                      render={() => (
                        <FormItem className="flex items-center">
                          <div className="w-2/6">
                            <FormLabel>{t("variables")}</FormLabel>
                          </div>
                          <div className="w-4/6">
                            <FormControl>
                              <ul className="">
                                {variableArray.fields.map((field, index) => (
                                  <li
                                    key={field._id}
                                    className="flex items-center gap-2 p-1"
                                  >
                                    <FormField
                                      control={form.control}
                                      name={`variables.${index}.name`}
                                      render={({ field }) => (
                                        <FormItem className="space-y-1 w-1/2">
                                          <FormLabel className="text-xs text-right">
                                            {t("variableName")}
                                          </FormLabel>
                                          <FormControl className="flex-1">
                                            <Input {...field} />
                                          </FormControl>
                                          <FormMessage />
                                        </FormItem>
                                      )}
                                    />
                                    <FormField
                                      control={form.control}
                                      name={`variables.${index}.value`}
                                      render={({ field }) => (
                                        <FormItem className="space-y-1 w-1/2">
                                          <FormLabel className="text-xs text-right">
                                            {t("variableValue")}
                                          </FormLabel>
                                          <FormControl>
                                            <Input {...field} />
                                          </FormControl>
                                          <FormMessage />
                                        </FormItem>
                                      )}
                                    />
                                    <button
                                      type="button"
                                      className="group transition p-1.5 flex-none rounded-lg hover:bg-red-200 hover-grow-sm"
                                      onClick={() =>
                                        variableArray.remove(index)
                                      }
                                    >
                                      <Trash2
                                        className="stroke-gray-500 dark:stroke-gray-400 group-hover:stroke-red-500"
                                        size={16}
                                      />
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </FormControl>
                            <Button
                              type="button"
                              variant="secondary"
                              className="relative mt-1 rounded-lg h-7 left-[50%] translate-x-[-50%]"
                              onClick={() =>
                                variableArray.append({
                                  name: "",
                                  value: "",
                                })
                              }
                            >
                              <Plus />
                            </Button>
                          </div>
                        </FormItem>
                      )}
                    />
                  </>
                )}

                {openMode === OPEN_MODE.LINK_POPUP && (
                  <OpenModeToggleField
                    control={form.control}
                    name="linkPopupOption.openMode"
                    formLabel={t("displayMode")}
                    type="search"
                    description={t("linkPopup_displayMode_desc")}
                  />
                )}

                {openMode === OPEN_MODE.HOVER_CARD && (
                  <HoverCardSection form={form} />
                )}

                {openMode === OPEN_MODE.COPY && (
                  <>
                    <SelectField
                      control={form.control}
                      name="copyOption"
                      formLabel={t("copyOption")}
                      options={e2a(COPY_OPTION).map((opt) => ({
                        name: t(`copyOption_${opt}`),
                        value: opt,
                      }))}
                    />
                    <SwitchField
                      control={form.control}
                      name="showCopiedMessage"
                      formLabel={t("showCopiedMessage")}
                      stateLabels={{
                        on: t("showCopiedMessage_on"),
                        off: t("showCopiedMessage_off"),
                      }}
                      fallbackValue
                      className="pt-1"
                    />
                  </>
                )}

                {/* details */}

                <Collapsible
                  className={cn(
                    collapsibleCss.collapse,
                    "flex flex-col items-end",
                  )}
                >
                  <CollapsibleTrigger className="flex items-center hover:bg-hover p-2 py-1.5 rounded-lg text-sm">
                    <ChevronsUpDown
                      size={18}
                      className={cn(css.icon, collapsibleCss.iconUpDown)}
                    />
                    <ChevronsDownUp
                      size={18}
                      className={cn(css.icon, collapsibleCss.iconDownUp)}
                    />
                    <span className="ml-0.5">{t("labelDetail")}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent
                    className={cn(
                      collapsibleCss.CollapsibleContent,
                      "w-full space-y-3 py-2",
                    )}
                  >
                    {openMode === OPEN_MODE.LINK_POPUP && (
                      <SelectField
                        control={form.control}
                        name="linkPopupOption.openModeSecondary"
                        formLabel={t("openModeSecondary")}
                        description={t("openModeSecondary_desc")}
                        options={SEARCH_OPEN_MODE.map((mode) => ({
                          name: t(`openMode_${mode}`),
                          value: mode,
                        }))}
                      />
                    )}

                    {openMode === OPEN_MODE.PAGE_ACTION && (
                      <SwitchField
                        control={form.control}
                        name="pageActionOption.clearFirstInput"
                        formLabel={t("clearFirstInput")}
                        description={t("clearFirstInput_desc")}
                        tooltip={t("clearFirstInput_tooltip")}
                        fallbackValue
                      />
                    )}

                    <IconField
                      control={form.control}
                      nameUrl="iconUrl"
                      nameSvg="iconSvg"
                      nameExclude="excludeFromGlobalIconColor"
                      targetUrl={iconUrlSrc}
                      formLabel={t("iconUrl")}
                      description={
                        isSearchOpenMode(openMode) || openMode === OPEN_MODE.API
                          ? t("iconUrl_desc")
                          : openMode === OPEN_MODE.PAGE_ACTION
                            ? t("iconUrl_desc_pageAction")
                            : openMode === OPEN_MODE.AI_PROMPT
                              ? t("iconUrl_desc_aiPrompt")
                              : ""
                      }
                    />

                    {isSearchOpenMode(openMode) && (
                      <SelectField
                        control={form.control}
                        name="spaceEncoding"
                        formLabel={t("spaceEncoding")}
                        options={e2a(SPACE_ENCODING).map((enc) => ({
                          name: t(`spaceEncoding_${enc}`),
                          value: enc,
                        }))}
                        description={t("spaceEncoding_desc")}
                      />
                    )}

                    {(openMode === OPEN_MODE.WINDOW ||
                      (openMode === OPEN_MODE.LINK_POPUP &&
                        (linkPopupOpenMode === OPEN_MODE.WINDOW ||
                          linkPopupOpenModeSecondary ===
                            OPEN_MODE.WINDOW))) && (
                      <SelectField
                        control={form.control}
                        name="windowState"
                        formLabel={t("windowState")}
                        description={t("windowState_desc")}
                        options={Object.values(WINDOW_STATE).map((state) => ({
                          name: t(`windowState_${state}`),
                          value: state,
                        }))}
                      />
                    )}

                    {!isHubEdit && (
                      <SelectField
                        control={form.control}
                        name="parentFolderId"
                        formLabel={t("parentFolderId")}
                        options={[EmptyFolder, ...folders].map((folder) => ({
                          name: folder.title,
                          value: folder.id,
                          iconUrl: folder.iconUrl,
                          iconSvg: folder.iconSvg,
                          level: calcLevel(folder, folders),
                        }))}
                      />
                    )}

                    <FormField
                      control={form.control}
                      name="id"
                      render={({ field }) => (
                        <FormItem className="hidden">
                          <FormControl>
                            <input
                              {...register("id", { value: field.value })}
                              type="hidden"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </ScrollArea>
          </Form>

          <DialogFooter className="pt-0 pr-4">
            <DialogClose asChild>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => (closeByRef.current = "cancel")}
              >
                {t("labelCancel")}
              </Button>
            </DialogClose>
            {isShared && !isHubEdit && onSubmitAndShare && (
              <Button
                type="button"
                size="lg"
                className="px-5"
                onClick={form.handleSubmit((data) => {
                  const processed = processFormData(data)
                  closeByRef.current = "saved"
                  onSubmitAndShare(processed)
                  onOpenChange(false)
                  reset(InitialValues)
                }, onInvalid)}
              >
                <CloudUpload />
                {t("labelShare")}
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              className="px-5"
              onClick={form.handleSubmit((data) => {
                const processed = processFormData(data)
                closeByRef.current = "saved"
                onSubmit(processed)
                onOpenChange(false)
                reset(InitialValues)
              }, onInvalid)}
              data-testid={TEST_IDS.submitCommandButton}
            >
              {isHubEdit ? <CloudUpload /> : <Save />}
              {isHubEdit
                ? t("labelShare")
                : isEdit
                  ? t("labelUpdate")
                  : t("labelSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogPortal>

      <SearchUrlAssistDialog
        open={assistDialogOpen}
        onOpenChange={setAssistDialogOpen}
        initialSearchResultUrl={searchUrl}
      />
    </Dialog>
  )
}
