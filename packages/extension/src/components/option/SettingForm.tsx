import { useState, useEffect, useRef, useCallback } from "react"
import { CSSTransition } from "react-transition-group"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch, type Control } from "react-hook-form"
import {
  MessageSquareMore,
  SquareTerminal,
  Eye,
  BookOpen,
  Paintbrush,
  AppWindow,
} from "lucide-react"

import { Form } from "@/components/ui/form"
import { LoadingIcon } from "@/components/option/LoadingIcon"
import { InputField } from "@/components/option/field/InputField"
import { SelectField } from "@/components/option/field/SelectField"
import { SwitchField } from "@/components/option/field/SwitchField"
import { getDragOpenModes } from "@/components/option/field/openModes"
import { PopupPlacement } from "@/components/option/editor/PopupPlacement"
import { PopupSpeed } from "@/components/option/editor/PopupSpeed"
import {
  toPopupSpeedValues,
  type PopupSpeedValues,
} from "@/services/option/popupSpeed"
import { CommandList } from "@/components/option/editor/CommandList"
import {
  PageRuleList,
  pageRuleSchema,
} from "@/components/option/editor/PageRuleList"
import { UserStyleList } from "@/components/option/editor/UserStyleList"
import { ShortcutList } from "@/components/option/editor/ShortcutList"
import { InstantCommandSection } from "@/components/option/editor/InstantCommandSection"
import { PrivacySection } from "@/components/option/PrivacySection"

import { t as _t } from "@/services/i18n"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)
import {
  STYLE,
  THEME,
  STARTUP_METHOD,
  KEYBOARD,
  DRAG_OPEN_MODE,
  LINK_COMMAND_ENABLED,
  LINK_COMMAND_STARTUP_METHOD,
  STYLE_VARIABLE,
} from "@/const"
import type { UserSettings } from "@/types"
import { isMac, isEmpty, sleep, e2a, cn } from "@/lib/utils"
import { isSelectionCommand, isLinkCommand } from "@/lib/commandGuards"
import { toCommandTree, toFlatten } from "@/services/option/commandTree"
import { removeUnstoredParam } from "@/services/option/commandUtils"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { Settings } from "@/services/settings/settings"
import { recordSettingFieldChange } from "@/services/optionScreenAnalytics"
import { isSidePanelSupported } from "@/services/sidePanelSupport"
import DefaultSettings, {
  emptySettings,
} from "@/services/option/defaultSettings"
import {
  LINK_HOLD_DURATION_MIN,
  LINK_HOLD_DURATION_MAX,
  isLinkHoldDurationSavable,
} from "@/services/option/holdDuration"

import {
  commandSchema,
  folderSchema,
  popupPlacementSchema,
  shortcutSettingsSchema,
  userStyleSchema,
  instantCommandSettingsSchema,
} from "@/types/schema"

// Side panel is an optional capability (e.g. not available on Opera).
// API availability does not change at runtime, so evaluate it once.
const sidePanelSupported = isSidePanelSupported()

// How long the saving indicator stays after a save finishes.
const SAVING_INDICATOR_MS = 1000

const formSchema = z
  .object({
    startupMethod: z
      .object({
        method: z.nativeEnum(STARTUP_METHOD),
        keyboardParam: z.nativeEnum(KEYBOARD).optional(),
        leftClickHoldParam: z
          .number({ message: t("zod_number") })
          .min(50, { message: t("zod_number_min", ["50"]) })
          .max(500, { message: t("zod_number_max", ["500"]) })
          .optional(),
        keepMenuOpenOnFocusChange: z.boolean().optional(),
      })
      .strict(),
    popupPlacement: popupPlacementSchema,
    windowOption: z
      .object({
        sidePanelAutoHide: z.boolean(),
        popupAutoCloseDelay: z
          .number({ message: t("zod_number") })
          .min(0, { message: t("zod_number_min", ["0"]) })
          .max(10000, { message: t("zod_number_max", ["10000"]) })
          .optional(),
      })
      .strict(),
    style: z.nativeEnum(STYLE),
    theme: z.nativeEnum(THEME),
    followBrowserZoom: z.boolean(),
    commands: z.array(commandSchema).min(1),
    folders: z.array(folderSchema),
    linkCommand: z
      .object({
        enabled: z
          .nativeEnum(LINK_COMMAND_ENABLED)
          .refine((v) => v !== LINK_COMMAND_ENABLED.INHERIT),
        openMode: z.nativeEnum(DRAG_OPEN_MODE),
        showIndicator: z.boolean(),
        sidePanelAutoHide: z.boolean(),
        startupMethod: z
          .object({
            method: z.nativeEnum(LINK_COMMAND_STARTUP_METHOD),
            keyboardParam: z.nativeEnum(KEYBOARD).optional(),
            threshold: z
              .number({ message: t("zod_number") })
              .min(50, { message: t("zod_number_min", ["50"]) })
              .max(400, { message: t("zod_number_max", ["400"]) })
              .optional(),
            leftClickHoldParam: z
              .number({ message: t("zod_number") })
              .min(LINK_HOLD_DURATION_MIN, {
                message: t("zod_number_min", [`${LINK_HOLD_DURATION_MIN}`]),
              })
              .max(LINK_HOLD_DURATION_MAX, {
                message: t("zod_number_max", [`${LINK_HOLD_DURATION_MAX}`]),
              })
              .optional(),
          })
          .strict(),
      })
      .strict(),
    pageRules: z.array(pageRuleSchema),
    userStyles: z.array(userStyleSchema),
    shortcuts: shortcutSettingsSchema,
    instantCommand: instantCommandSettingsSchema.optional(),
  })
  .strict()

type FormValues = z.infer<typeof formSchema>
export type SettingsFormType = Omit<UserSettings, "settingVersion">

type PopupSpeedFieldProps = {
  control: Control<FormValues>
  onSubmit: (data: PopupSpeedValues) => void
  startupMethod: STARTUP_METHOD
}

/**
 * Watches the user styles so the speed editor follows values updated
 * outside of it (e.g. when settings are loaded), without re-rendering the
 * whole settings form on every style edit.
 */
function PopupSpeedField({
  control,
  onSubmit,
  startupMethod,
}: PopupSpeedFieldProps) {
  const userStyles = useWatch({ control, name: "userStyles" })
  return (
    <PopupSpeed
      onSubmit={onSubmit}
      defaultValues={toPopupSpeedValues(userStyles)}
      startupMethod={startupMethod}
    />
  )
}

export function SettingForm({ className }: { className?: string }) {
  const [isSaving, setIsSaving] = useState(false)
  // Timer of the debounced save. Set while an edit waits to be saved.
  const saveToRef = useRef<number>()
  // Loads and saves can overlap, so count them.
  const loadingCountRef = useRef(0)
  const savingCountRef = useRef(0)
  // Whether a load was skipped because of an edit not stored yet.
  const reloadAfterSaveRef = useRef(false)
  const loadingRef = useRef<HTMLDivElement>(null)
  const os = isMac() ? "mac" : "windows"
  const keyboardOptions = e2a(KEYBOARD)
    .filter((k) => k !== KEYBOARD.META)
    .map((key) => ({
      name: t(`keyboardParam_${key}_${os}`),
      value: key,
    }))

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    mode: "onChange",
    defaultValues: {
      startupMethod: emptySettings.startupMethod,
      popupPlacement: emptySettings.popupPlacement,
      windowOption: emptySettings.windowOption,
      style: emptySettings.style,
      theme: emptySettings.theme,
      followBrowserZoom: emptySettings.followBrowserZoom,
      commands: [], // Empty array to avoid type conflicts
      folders: emptySettings.folders,
      linkCommand: emptySettings.linkCommand,
      pageRules: emptySettings.pageRules,
      userStyles: emptySettings.userStyles,
      shortcuts: emptySettings.shortcuts,
      instantCommand: emptySettings.instantCommand,
    },
  })
  const { reset, getValues, setValue, register, subscribe } = form

  const startupMethod = useWatch({
    control: form.control,
    name: "startupMethod.method",
    defaultValue: STARTUP_METHOD.TEXT_SELECTION,
  })

  const linkCommandMethod = useWatch({
    control: form.control,
    name: "linkCommand.startupMethod.method",
    defaultValue: LINK_COMMAND_STARTUP_METHOD.KEYBOARD,
  })

  const linkCommandOpenMode = useWatch({
    control: form.control,
    name: "linkCommand.openMode",
    defaultValue: DRAG_OPEN_MODE.PREVIEW_POPUP,
  })

  const linkCommandSidePanelUnsupported =
    !sidePanelSupported &&
    linkCommandOpenMode === DRAG_OPEN_MODE.PREVIEW_SIDE_PANEL

  // Common function to load and transform settings data
  const loadSettingsData = async () => {
    const settings = await enhancedSettings.get({ excludeOptions: true })
    // Convert linkCommand option
    const linkCommands = settings.commands.filter(isLinkCommand)
    if (linkCommands.length > 0) {
      const linkCommand = linkCommands[0]
      settings.linkCommand = {
        ...settings.linkCommand,
        openMode: linkCommand.openMode,
      }
    }
    settings.commands = settings.commands.filter(isSelectionCommand)
    // Settings saved before the theme option existed lack it.
    settings.theme = settings.theme ?? THEME.SYSTEM
    // Settings saved before the zoom option existed lack it.
    settings.followBrowserZoom = settings.followBrowserZoom ?? true
    return settings as FormValues
  }

  // Update form with latest settings
  const updateFormSettings = async () => {
    loadingCountRef.current++
    try {
      const settings = await loadSettingsData()
      // The loaded settings may lack an edit that is not stored yet, so they
      // must not replace it. Load again once it is saved.
      if (saveToRef.current != null || savingCountRef.current > 0) {
        reloadAfterSaveRef.current = true
        return
      }
      // Use reset with keepDefaultValues to maintain controlled behavior
      reset(settings, { keepDefaultValues: false })
      await sleep(100)
    } finally {
      loadingCountRef.current--
    }
  }

  // Initial settings load
  useEffect(() => {
    const initializeSettings = async () => {
      await updateFormSettings()
    }
    initializeSettings()
  }, [])

  // Handle settings synchronization across tabs and windows
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === "visible") {
        await updateFormSettings()
      }
    }

    const handleSettingsChange = async () => {
      await updateFormSettings()
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    Settings.addChangedListener(handleSettingsChange)

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      Settings.removeChangedListener(handleSettingsChange)
    }
  }, [])

  const updateSettings = async (settings: SettingsFormType) => {
    savingCountRef.current++
    try {
      const current = await enhancedSettings.get({ excludeOptions: true })
      // Do not save a hold duration changed below the minimum. The field
      // shows the validation error instead. An older value below the
      // minimum is kept until the user changes it.
      if (
        !isLinkHoldDurationSavable(
          settings.linkCommand?.startupMethod?.leftClickHoldParam,
          current.linkCommand?.startupMethod?.leftClickHoldParam,
        )
      ) {
        return
      }
      setIsSaving(true)
      const linkCommands = current.commands.filter(isLinkCommand).map((c) => ({
        ...c,
        openMode: settings.linkCommand.openMode,
      }))

      // sort commands
      const commandTree = toCommandTree(settings.commands, settings.folders)
      const commands = toFlatten(commandTree)
        .map((f: any) => f.content)
        .filter(isSelectionCommand)
        .map(removeUnstoredParam)

      settings.commands = [...commands, ...linkCommands]
      await Settings.set({
        ...current,
        ...settings,
      })
    } catch (e) {
      console.error("Failed to update settings!", settings)
      console.error(e)
    } finally {
      // Keep the saving indicator for a while without delaying the caller.
      window.setTimeout(() => setIsSaving(false), SAVING_INDICATOR_MS)
      savingCountRef.current--
      // If another edit is waiting, its own save loads the settings instead.
      if (
        reloadAfterSaveRef.current &&
        saveToRef.current == null &&
        savingCountRef.current === 0
      ) {
        reloadAfterSaveRef.current = false
        updateFormSettings()
      }
    }
  }

  // Shows the saving indicator for a save made outside this form, e.g. the
  // privacy choices, which are saved under their own storage key.
  const showSaving = useCallback((saving: Promise<unknown>) => {
    setIsSaving(true)
    saving.finally(() => {
      window.setTimeout(() => setIsSaving(false), SAVING_INDICATOR_MS)
    })
  }, [])

  // Saves the form right away, taking over the pending debounced save.
  const saveNow = async () => {
    clearTimeout(saveToRef.current)
    saveToRef.current = undefined
    await updateSettings(structuredClone(getValues()) as SettingsFormType)
  }

  const handlePopupPlacementSubmit = async (data: any) => {
    const { side, align, alignOffset, sideOffset } = data
    const popupPlacement = {
      side,
      align,
      sideOffset,
      alignOffset,
    }
    const current = getValues("popupPlacement") as unknown as
      Record<string, unknown> | undefined
    const changed = Object.entries(popupPlacement).some(
      ([key, value]) => String(current?.[key]) !== String(value),
    )
    setValue("popupPlacement", popupPlacement)
    // Set by the placement editor, so not seen as an edit of the form.
    if (changed) recordSettingFieldChange("popupPlacement", undefined)
  }

  const handlePopupSpeedSubmit = async (data: PopupSpeedValues) => {
    const userStyles = getValues("userStyles")
    const valueOf = (name: STYLE_VARIABLE) =>
      String(userStyles.find((style) => style.name === name)?.value)
    const changed =
      valueOf(STYLE_VARIABLE.POPUP_DELAY) !== String(data.popupDelay) ||
      valueOf(STYLE_VARIABLE.POPUP_DURATION) !== String(data.popupDuration)
    const updatedStyles = userStyles.filter(
      (style) =>
        style.name !== STYLE_VARIABLE.POPUP_DELAY &&
        style.name !== STYLE_VARIABLE.POPUP_DURATION,
    )
    updatedStyles.push(
      { name: STYLE_VARIABLE.POPUP_DELAY, value: data.popupDelay },
      { name: STYLE_VARIABLE.POPUP_DURATION, value: data.popupDuration },
    )
    setValue("userStyles", updatedStyles)
    // Set by the speed editor, so not seen as an edit of the form.
    if (changed) recordSettingFieldChange("userStyles", undefined)
  }

  // Set default value for startupMethod.
  useEffect(() => {
    if (startupMethod === STARTUP_METHOD.KEYBOARD) {
      const val = getValues("startupMethod.keyboardParam")
      if (isEmpty(val)) {
        setValue("startupMethod.keyboardParam", KEYBOARD.SHIFT)
      }
    } else if (startupMethod === STARTUP_METHOD.LEFT_CLICK_HOLD) {
      const val = getValues("startupMethod.leftClickHoldParam")
      if (val == null || isNaN(val)) {
        setValue("startupMethod.leftClickHoldParam", 200)
      }
    }
  }, [startupMethod, setValue, getValues])

  // Set default value for linkCommand.startupMethod.
  useEffect(() => {
    if (linkCommandMethod === LINK_COMMAND_STARTUP_METHOD.KEYBOARD) {
      const val = getValues("linkCommand.startupMethod.keyboardParam")
      if (isEmpty(val)) {
        setValue(
          "linkCommand.startupMethod.keyboardParam",
          DefaultSettings.linkCommand.startupMethod.keyboardParam,
        )
      }
    } else if (linkCommandMethod === LINK_COMMAND_STARTUP_METHOD.DRAG) {
      const val = getValues("linkCommand.startupMethod.threshold")
      if (val == null || isNaN(val)) {
        setValue(
          "linkCommand.startupMethod.threshold",
          DefaultSettings.linkCommand.startupMethod.threshold,
        )
      }
    } else if (
      linkCommandMethod === LINK_COMMAND_STARTUP_METHOD.LEFT_CLICK_HOLD
    ) {
      const val = getValues("linkCommand.startupMethod.leftClickHoldParam")
      if (val == null || isNaN(val)) {
        setValue(
          "linkCommand.startupMethod.leftClickHoldParam",
          DefaultSettings.linkCommand.startupMethod.leftClickHoldParam,
        )
      }
    }
  }, [linkCommandMethod])

  useEffect(() => {
    // Save after 500 ms to storage.
    const subscription = subscribe({
      formState: { values: true },
      callback: ({ type, values, name }) => {
        // Only the user's own edits have a type.
        if (type === "change") recordSettingFieldChange(name, values)
        // Loading the settings changes the values too: do not save those
        // changes, but keep the ones the user makes in the meantime, which
        // are the only ones that have a type.
        if (loadingCountRef.current > 0 && type !== "change") return

        clearTimeout(saveToRef.current)
        saveToRef.current = window.setTimeout(() => {
          saveToRef.current = undefined
          if (values == null) return
          updateSettings(values as SettingsFormType)
        }, 1 * 500 /* ms */)
      },
    })
    return () => {
      clearTimeout(saveToRef.current)
      subscription()
    }
  }, [subscribe])

  return (
    <Form {...form}>
      <CSSTransition
        in={isSaving}
        timeout={300}
        classNames="drop-in"
        unmountOnExit
        nodeRef={loadingRef}
      >
        <LoadingIcon ref={loadingRef}>
          <span>{_t("saving")}</span>
        </LoadingIcon>
      </CSSTransition>

      {/*
        Not a <form>: the settings are saved automatically and never
        submitted. In a form, Enter in a text field submits it implicitly,
        which clicks the first button without a type, e.g. an edit button of
        the command list. Most dialogs of this page render inside this element,
        so that happened for Enter in their fields too (#705).
      */}
      <div
        id="InputForm"
        className={cn(
          "space-y-10 w-[600px] mx-auto pb-20 text-gray-700 dark:text-gray-300",
          className,
        )}
      >
        <section id="startupMethod" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <MessageSquareMore
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("startupMethod")}
          </h3>
          <p className="text-base">{t("startupMethod_desc")}</p>
          <SelectField
            control={form.control}
            name="startupMethod.method"
            formLabel={t("startupMethod_method")}
            options={e2a(STARTUP_METHOD).map((method) => ({
              name: t(`startupMethod_${method}`),
              value: method,
            }))}
          />
          {startupMethod !== STARTUP_METHOD.CONTEXT_MENU && (
            <SelectField
              control={form.control}
              name="style"
              formLabel={t("style")}
              options={e2a(STYLE).map((style) => ({
                name: t(`style_${style}`),
                value: style,
              }))}
            />
          )}
          {startupMethod === STARTUP_METHOD.KEYBOARD && (
            <SelectField
              control={form.control}
              name="startupMethod.keyboardParam"
              formLabel={t("startupMethod_param_keyboard")}
              placeholder={t("startupMethod_keyboard_placeholder")}
              options={keyboardOptions}
            />
          )}
          {startupMethod === STARTUP_METHOD.LEFT_CLICK_HOLD && (
            <InputField
              control={form.control}
              name="startupMethod.leftClickHoldParam"
              formLabel={t("startupMethod_param_leftClickHold")}
              unit="ms"
              inputProps={{
                type: "number",
                min: 50,
                max: 500,
                step: 10,
                ...register("startupMethod.leftClickHoldParam", {
                  valueAsNumber: true,
                }),
              }}
            />
          )}
          {getValues("popupPlacement") != null &&
            startupMethod !== STARTUP_METHOD.CONTEXT_MENU && (
              <PopupPlacement
                onSubmit={handlePopupPlacementSubmit}
                defaultValues={getValues("popupPlacement")}
              />
            )}

          {startupMethod !== STARTUP_METHOD.CONTEXT_MENU && (
            <>
              <PopupSpeedField
                control={form.control}
                onSubmit={handlePopupSpeedSubmit}
                startupMethod={startupMethod}
              />

              <SwitchField
                control={form.control}
                name="startupMethod.keepMenuOpenOnFocusChange"
                formLabel={t("keepMenuOpenOnFocusChange")}
                tooltip={t("keepMenuOpenOnFocusChange_desc")}
              />
            </>
          )}
        </section>
        <hr />
        <section id="commands" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <SquareTerminal
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("commands")}
          </h3>
          <p className="text-base">{t("commands_desc")}</p>
          <CommandList control={form.control} saveNow={saveNow} />
        </section>
        <hr />

        <section id="shortcuts" className="space-y-3">
          <ShortcutList control={form.control} />
        </section>
        <hr />

        <section id="instantCommand" className="space-y-3">
          <InstantCommandSection
            control={form.control}
            keyboardOptions={keyboardOptions}
          />
        </section>
        <hr />

        <section id="linkCommand" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <Eye
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("linkCommand")}
          </h3>
          <p className="text-base">{t("linkCommand_desc")}</p>
          <SelectField
            control={form.control}
            name="linkCommand.enabled"
            formLabel={t("linkCommandEnabled")}
            options={e2a(LINK_COMMAND_ENABLED)
              .filter((opt) => opt !== LINK_COMMAND_ENABLED.INHERIT)
              .map((opt) => ({
                name: t(`linkCommand_enabled${opt}`),
                value: opt,
              }))}
          />
          <SelectField
            control={form.control}
            name="linkCommand.openMode"
            formLabel={t("openMode")}
            description={
              linkCommandSidePanelUnsupported
                ? t("openMode_sidePanel_unsupported_desc")
                : undefined
            }
            options={getDragOpenModes(linkCommandOpenMode).map((opt) => ({
              name: t(`openMode_${opt}`),
              value: opt,
              disabled:
                !sidePanelSupported &&
                opt === DRAG_OPEN_MODE.PREVIEW_SIDE_PANEL,
            }))}
          />
          <SelectField
            control={form.control}
            name="linkCommand.startupMethod.method"
            formLabel={t("linkCommandStartupMethod_method")}
            options={e2a(LINK_COMMAND_STARTUP_METHOD).map((opt) => ({
              name: t(`linkCommandStartupMethod_${opt}`),
              value: opt,
            }))}
          />
          {linkCommandMethod === LINK_COMMAND_STARTUP_METHOD.KEYBOARD && (
            <SelectField
              control={form.control}
              name="linkCommand.startupMethod.keyboardParam"
              formLabel={t("linkCommandStartupMethod_keyboard")}
              options={keyboardOptions}
            />
          )}
          {linkCommandMethod === LINK_COMMAND_STARTUP_METHOD.DRAG && (
            <InputField
              control={form.control}
              name="linkCommand.startupMethod.threshold"
              formLabel={t("linkCommandStartupMethod_threshold")}
              description={t("linkCommandStartupMethod_threshold_desc")}
              unit="px"
              inputProps={{
                type: "number",
                min: 50,
                max: 400,
                step: 10,
                ...register("linkCommand.startupMethod.threshold", {
                  valueAsNumber: true,
                }),
              }}
            />
          )}
          {linkCommandMethod ===
            LINK_COMMAND_STARTUP_METHOD.LEFT_CLICK_HOLD && (
            <InputField
              control={form.control}
              name="linkCommand.startupMethod.leftClickHoldParam"
              formLabel={t("linkCommandStartupMethod_leftClickHoldParam")}
              description={t(
                "linkCommandStartupMethod_leftClickHoldParam_desc",
              )}
              unit="ms"
              inputProps={{
                type: "number",
                min: LINK_HOLD_DURATION_MIN,
                max: LINK_HOLD_DURATION_MAX,
                step: 10,
                ...register("linkCommand.startupMethod.leftClickHoldParam", {
                  valueAsNumber: true,
                }),
              }}
            />
          )}
          <SwitchField
            control={form.control}
            name="linkCommand.showIndicator"
            formLabel={t("showIndicator")}
            description={t("showIndicator_desc")}
          />
          {sidePanelSupported &&
            linkCommandOpenMode === DRAG_OPEN_MODE.PREVIEW_SIDE_PANEL && (
              <SwitchField
                control={form.control}
                name="linkCommand.sidePanelAutoHide"
                formLabel={t("sidePanelAutoHide_link")}
                tooltip={t("sidePanelAutoHide_link_desc")}
              />
            )}
        </section>
        <hr />

        <section id="windowSettings" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <AppWindow
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("windowSettings")}
          </h3>
          <p className="text-base">{t("windowSettings_desc")}</p>

          <InputField
            control={form.control}
            name="windowOption.popupAutoCloseDelay"
            formLabel={t("popupAutoCloseDelay")}
            tooltip={t("popupAutoCloseDelay_desc")}
            unit="ms"
            inputProps={{
              type: "number",
              min: 0,
              max: 10000,
              step: 100,
              placeholder: t("popupAutoCloseDelay_placeholder"),
              ...register("windowOption.popupAutoCloseDelay", {
                setValueAs: (v) => (v === "" ? undefined : Number(v)),
              }),
            }}
          />

          {sidePanelSupported && (
            <SwitchField
              control={form.control}
              name="windowOption.sidePanelAutoHide"
              formLabel={t("sidePanelAutoHide")}
              tooltip={t("sidePanelAutoHide_desc")}
            />
          )}
        </section>
        <hr />

        <section id="pageRules" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <BookOpen
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("pageRules")}
          </h3>
          <p className="text-base">{t("pageRules_desc")}</p>
          <PageRuleList
            control={form.control}
            linkCommandEnabled={getValues("linkCommand.enabled")}
          />
        </section>
        <hr />
        <section id="userStyles" className="space-y-3">
          <h3 className="text-xl font-semibold flex items-center">
            <Paintbrush
              size={22}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            {t("userStyles")}
          </h3>
          <p className="text-base">{t("userStyles_desc")}</p>
          <SelectField
            control={form.control}
            name="theme"
            formLabel={t("theme")}
            description={t("theme_desc")}
            options={e2a(THEME).map((theme) => ({
              name: t(`theme_${theme}`),
              value: theme,
            }))}
          />
          <SwitchField
            control={form.control}
            name="followBrowserZoom"
            formLabel={t("followBrowserZoom")}
            description={t("followBrowserZoom_desc")}
            tooltip={t("followBrowserZoom_tooltip")}
          />
          <UserStyleList control={form.control} />
        </section>
        <hr />
        <PrivacySection onSave={showSaving} />
      </div>
    </Form>
  )
}
