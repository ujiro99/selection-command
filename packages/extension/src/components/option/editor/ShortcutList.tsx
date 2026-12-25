import { useEffect, useState, useMemo } from "react"
import { useFieldArray, useWatch, useFormContext } from "react-hook-form"
import { Keyboard, ExternalLink } from "lucide-react"
import { SelectField } from "@/components/option/field/SelectField"
import type { SelectOptionType } from "@/components/option/field/SelectField"
import { t as _t } from "@/services/i18n"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"
import type { Command, CommandFolder, ShortcutCommand } from "@/types"
import {
  OPEN_MODE,
  OPEN_MODE_SERVICE_WORKER,
  PAGE_ACTION_OPEN_MODE,
  SHORTCUT_PLACEHOLDER,
  SHORTCUT_NO_SELECTION_BEHAVIOR,
} from "@/const"
import {
  toCommandTree,
  toFlatten,
  calcLevel,
} from "@/services/option/commandTree"
import { cn } from "@/lib/utils"
import {
  isAiPromptCommand,
  isSearchCommand,
  isPageActionCommand,
} from "@/lib/commandGuards"
import css from "./ShortcutList.module.css"
import { INSERT, toInsertTemplate } from "@/services/pageAction"
import { paramToStr } from "@/services/pageAction/helper"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

type ShortcutListProps = {
  control: any
}

// Checks whether the given text references the selected text or clipboard placeholder.
const hasSelectionOrClipboardPlaceholder = (text: string) =>
  text.includes(toInsertTemplate(INSERT.SELECTED_TEXT)) ||
  text.includes(toInsertTemplate(INSERT.CLIPBOARD))

const hasSelectionPlaceholder = (text: string) =>
  text.includes(toInsertTemplate(INSERT.SELECTED_TEXT))

// Checks whether the command references a placeholder matched by
// `hasPlaceholder`, regardless of openMode.
const referencesPlaceholder = (
  command: Command,
  hasPlaceholder: (text: string) => boolean,
): boolean => {
  if (isSearchCommand(command) || command.openMode === OPEN_MODE.API) {
    return command.searchUrl?.includes("%s") ?? false
  }

  if (isPageActionCommand(command)) {
    return command.pageActionOption.steps.some((step) =>
      hasPlaceholder(paramToStr(step.param)),
    )
  }

  if (isAiPromptCommand(command)) {
    return hasPlaceholder(command.aiPromptOption.prompt)
  }

  // copy / getTextStyles / linkPopup always operate on the current selection.
  return true
}

// Checks whether the command references the selected text or clipboard at
// all, regardless of openMode. Used to decide whether the "no selection
// behavior" setting has any effect on the command.
const willUseClipboard = (command: Command): boolean =>
  referencesPlaceholder(command, hasSelectionOrClipboardPlaceholder)

const isTextSelectionOnly = (command: Command) => {
  const { openMode } = command

  // Search and AiPrompt commands can use the clipboard in every open mode,
  // the side panel included: the service worker reads it through the
  // offscreen document, which works while the side panel has the focus.
  if (isSearchCommand(command) || isAiPromptCommand(command)) {
    return false
  }

  if (isPageActionCommand(command)) {
    return (
      command.pageActionOption.openMode === PAGE_ACTION_OPEN_MODE.CURRENT_TAB &&
      willUseClipboard(command)
    )
  }

  return !Object.values(OPEN_MODE_SERVICE_WORKER).includes(openMode as any)
}

const referencesSelection = (command: Command): boolean =>
  referencesPlaceholder(command, hasSelectionPlaceholder)

const createNameRender = (command: Command) => {
  return isTextSelectionOnly(command)
    ? (name: string) => (
        <span className="truncate">
          {name}
          <span
            className={cn(
              "absolute right-4 border rounded-lg px-2 py-0.5 text-[10px] text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 whitespace-nowrap",
              css.tag,
            )}
          >
            {t("shortcut_text_selection_only")}
          </span>
        </span>
      )
    : undefined
}

// Create flat list of commands and folders with proper hierarchy levels using toFlatten
const flattenCommandsAndFolders = (
  commands: Command[],
  folders: CommandFolder[],
): SelectOptionType[] => {
  const tree = toCommandTree(commands, folders)
  const flattenedNodes = toFlatten(tree)

  const result: SelectOptionType[] = []

  flattenedNodes.forEach((node) => {
    if ("openMode" in node.content) {
      // This is a command
      const command = node.content as Command
      const level = calcLevel(command, folders)

      result.push({
        name: command.title,
        value: command.id,
        iconUrl: command.iconUrl,
        nameRender: createNameRender(command),
        level: level,
      })
    } else {
      // This is a folder
      const folder = node.content as CommandFolder
      const level = calcLevel(folder, folders)

      result.push({
        name: folder.title,
        value: folder.id,
        iconUrl: folder.iconUrl,
        iconSvg: folder.iconSvg,
        level: level,
        isGroup: true, // Folders are not selectable
      })
    }
  })

  return result
}

export function ShortcutList({ control }: ShortcutListProps) {
  const [commands, setCommands] = useState<chrome.commands.Command[]>([])
  const { setValue } = useFormContext()
  const { fields, replace } = useFieldArray<{
    shortcuts: { shortcuts: ShortcutCommand[] }
  }>({
    control,
    name: "shortcuts.shortcuts",
  })
  const userCommands = useWatch({
    control,
    name: "commands",
    defaultValue: [],
  })
  const folders = useWatch({
    control,
    name: "folders",
    defaultValue: [],
  })
  const shortcutValues = useWatch({
    control,
    name: "shortcuts.shortcuts",
  })

  const isShortcutsEmpty = fields.length === 0

  useEffect(() => {
    if (!shortcutValues) return
    shortcutValues.forEach((shortcut: ShortcutCommand, index: number) => {
      const cmd = userCommands.find(
        (c: Command) => c?.id === shortcut?.commandId,
      )
      if (
        cmd &&
        isTextSelectionOnly(cmd) &&
        shortcut?.noSelectionBehavior !==
          SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING
      ) {
        setValue(
          `shortcuts.shortcuts.${index}.noSelectionBehavior`,
          SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
        )
      }
    })
  }, [shortcutValues, userCommands, setValue])

  const updateCommands = () => {
    chrome.commands.getAll((cmds) => {
      const filteredCommands = cmds.filter((cmd) => cmd.description !== "")
      setCommands(filteredCommands)
    })
  }

  useEffect(() => {
    // Initialize the commands on Chrome setting.
    updateCommands()

    // Update commands when the page becomes visible or focused
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        updateCommands()
      }
    }

    const handleFocus = () => {
      updateCommands()
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("focus", handleFocus)

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("focus", handleFocus)
    }
  }, [])

  useEffect(() => {
    // Initialize the shortcuts
    if (!isShortcutsEmpty) return
    const initialData = commands.map((cmd) => ({
      id: cmd.name || "",
      commandId: SHORTCUT_PLACEHOLDER,
      noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
    }))
    replace(initialData)
  }, [isShortcutsEmpty, replace, commands, userCommands])

  const options = useMemo(
    () => flattenCommandsAndFolders(userCommands, folders),
    [userCommands, folders],
  )

  const noSelectionOptions = [
    {
      name: t("shortcut_no_selection_do_nothing"),
      value: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
    },
    {
      name: t("shortcut_no_selection_use_clipboard"),
      value: SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD,
    },
  ]

  return (
    <div className="space-y-3">
      <div className="flex items-center">
        <Keyboard
          size={22}
          className="mr-2 stroke-gray-600 dark:stroke-gray-400"
        />
        <h3 className="text-xl font-semibold">{t("shortcuts")}</h3>
      </div>
      <p className="text-base">
        {t("shortcuts_desc")}
        <br />
        <span className="text-sm">
          {t("shortcuts_settings_desc")}{" "}
          <button
            type="button"
            onClick={() => Ipc.send(ServiceWorkerCommand.openShortcuts)}
            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
          >
            {t("shortcuts_settings_link")}
            <ExternalLink size={14} />
          </button>
        </span>
      </p>
      <div className="space-y-4">
        {fields.map((_, index) => {
          const chromeCmd = commands[index]
          if (!chromeCmd) return null

          const opts = [
            {
              name: t("shortcut_select_placeholder"),
              value: SHORTCUT_PLACEHOLDER,
            },
            ...options,
          ]

          const targetId = shortcutValues[index]?.commandId
          const selectedCmd = userCommands.find(
            (c: Command) => c?.id === targetId,
          )
          const showNoSel =
            selectedCmd &&
            !isTextSelectionOnly(selectedCmd) &&
            referencesSelection(selectedCmd)

          // Do not use field.id as the key: it is regenerated each time the form
          // is reset, e.g. after the auto-save. The row would be mounted again,
          // closing the select the user has open.
          return (
            <div key={chromeCmd.name ?? index} className="space-y-2">
              <SelectField
                control={control}
                name={`shortcuts.shortcuts.${index}.commandId`}
                formLabel={`${chromeCmd.description} (${chromeCmd.shortcut || t("shortcut_not_set")})`}
                options={opts}
              />
              {showNoSel && (
                <SelectField
                  control={control}
                  name={`shortcuts.shortcuts.${index}.noSelectionBehavior`}
                  formLabel={t("shortcut_no_selection_behavior")}
                  options={noSelectionOptions}
                  labelClass="ml-6 font-normal"
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
