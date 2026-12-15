import { Storage } from "@/services/storage"
import DefaultSettings, {
  DefaultCommands,
  getDefaultCommands,
  PopupPlacement,
  COMMAND_SEARCH_ID,
} from "../option/defaultSettings"
import {
  VERSION,
  INHERIT,
  LINK_COMMAND_STARTUP_METHOD,
  LINK_COMMAND_ENABLED,
  SIDE,
  ALIGN,
} from "@/const"
import type { SettingsType, Version } from "@/types"
import { generateId, versionDiff, VersionDiff } from "@/lib/utils"
import { isLinkCommand } from "@/lib/commandGuards"
import { getUILanguage } from "@/services/i18n"

export const migrate = async (
  data: SettingsType,
  { persistCommands = false } = {},
): Promise<SettingsType> => {
  const currentVersion = data.settingVersion

  if (versionDiff(currentVersion, "0.10.0") === VersionDiff.Old) {
    data = await migrate0_10_0(data, persistCommands)
  }
  if (versionDiff(currentVersion, "0.10.3") === VersionDiff.Old) {
    data = migrate0_10_3(data)
  }
  if (versionDiff(currentVersion, "0.11.3") === VersionDiff.Old) {
    data = migrate0_11_3(data)
  }
  if (versionDiff(currentVersion, "0.11.5") === VersionDiff.Old) {
    data = migrate0_11_5(data)
  }
  if (versionDiff(currentVersion, "0.11.9") === VersionDiff.Old) {
    data = migrate0_11_9(data)
  }
  if (versionDiff(currentVersion, "0.14.3") === VersionDiff.Old) {
    data = migrate0_14_3(data)
  }
  if (versionDiff(currentVersion, "0.15.1") === VersionDiff.Old) {
    data = migrate0_15_1(data)
  }
  if (versionDiff(currentVersion, "1.1.0") === VersionDiff.Old) {
    data = migrate1_1_0(data)
  }

  data.settingVersion = VERSION as Version
  return data
}

const migrate0_10_0 = async (
  data: SettingsType,
  persistCommands: boolean,
): Promise<SettingsType> => {
  // Add a link command if not exists.
  const linkCommands = data.commands.filter(isLinkCommand)
  if (linkCommands.length === 0) {
    const defaultLinkCommand = DefaultCommands.find(isLinkCommand)
    if (defaultLinkCommand != null) {
      data.commands.push(defaultLinkCommand)
      // Imports persist once after migration and validation.
      if (persistCommands) await Storage.setCommands(data.commands)
      console.debug("migrate 0.10.0 link command")
    }
  }
  return data
}

const migrate0_10_3 = (data: SettingsType): SettingsType => {
  // Add a linkCommand if not exists.
  if (data.linkCommand == null) {
    data.linkCommand = structuredClone(DefaultSettings.linkCommand)
    console.debug("migrate 0.10.3 link command")
  }
  if (data.linkCommand.enabled == null) {
    data.linkCommand.enabled = DefaultSettings.linkCommand.enabled
    console.debug("migrate 0.10.3 link command enabled")
  }
  return data
}

const migrate0_11_3 = (data: SettingsType): SettingsType => {
  // 1. Add linkCommand.startUpMethod if not exists.
  if (data.linkCommand.startupMethod == null) {
    data.linkCommand.startupMethod = DefaultSettings.linkCommand.startupMethod
  }

  // 2. Move threshold to linkCommand.startUpMethod
  data.linkCommand.startupMethod = {
    ...data.linkCommand.startupMethod,
    threshold: (data.linkCommand as any).threshold,
  }
  delete (data.linkCommand as any).threshold

  // 3. Change startUpMethod to drag if linkCommand is enabled.
  if (data.linkCommand.enabled) {
    data.linkCommand.startupMethod.method = LINK_COMMAND_STARTUP_METHOD.DRAG
  }
  return data
}

const migrate0_11_5 = (data: SettingsType): SettingsType => {
  // 1. Convert id of comamnds to uuid
  data.commands = data.commands.map((c) => {
    if (c.id.length === 36) return c
    c.id =
      DefaultCommands.find((dc) => dc.title === c.title)?.id ?? generateId()
    return c
  })

  // 2. PageRule: Set default value of linkCommandEnabled.
  data.pageRules = data.pageRules.map((pr) => {
    if (pr.linkCommandEnabled == null) {
      pr.linkCommandEnabled = LINK_COMMAND_ENABLED.INHERIT
    }
    return pr
  })

  return data
}

const migrate0_11_9 = (data: SettingsType): SettingsType => {
  // 1. Convert POPUP_PLACEMENT to PopupPlacement
  if (data.popupPlacement != null && typeof data.popupPlacement === "string") {
    const [oldSide, oldAlign] = (data.popupPlacement as string).split("-")
    data.popupPlacement = {
      ...PopupPlacement,
      side: oldSide as SIDE,
      align: (oldAlign as ALIGN) ?? ALIGN.center,
    }
  }

  // 2. Convert POPUP_PLACEMENT to PopupPlacement as PageRules
  if (data.pageRules != null && Array.isArray(data.pageRules)) {
    data.pageRules = data.pageRules.map((pr) => {
      if (
        pr.popupPlacement !== INHERIT &&
        typeof pr.popupPlacement === "string"
      ) {
        const [oldSide, oldAlign] = (pr.popupPlacement as string).split("-")
        pr.popupPlacement = {
          ...PopupPlacement,
          side: oldSide as SIDE,
          align: (oldAlign as ALIGN) ?? ALIGN.center,
        }
      }
      return pr
    })
  }

  return data
}

const migrate0_14_3 = (data: SettingsType): SettingsType => {
  // Add windowOption if not exists
  if (data.windowOption == null) {
    data.windowOption = DefaultSettings.windowOption
    console.debug("migrate 0.14.3: added windowOption")
  }
  return data
}

const migrate0_15_1 = (data: SettingsType): SettingsType => {
  // Add linkCommand.sidePanelAutoHide if not exists
  if (data.linkCommand != null && data.linkCommand.sidePanelAutoHide == null) {
    data.linkCommand.sidePanelAutoHide =
      DefaultSettings.linkCommand.sidePanelAutoHide
    console.debug("migrate 0.15.1: added linkCommand.sidePanelAutoHide")
  }
  return data
}

const migrate1_1_0 = (data: SettingsType): SettingsType => {
  // Add the "Search Commands on Hub" command if not exists.
  const hasCommandSearch = data.commands.some((c) => c.id === COMMAND_SEARCH_ID)
  if (!hasCommandSearch) {
    const defaultCommand = getDefaultCommands(getUILanguage()).find(
      (c) => c.id === COMMAND_SEARCH_ID,
    )
    if (defaultCommand != null) {
      data.commands.push(defaultCommand)
      console.debug("migrate 1.1.0: added command search")
    }
  }
  // Add startupMethod.keepMenuOpenOnFocusChange if not exists
  if (
    data.startupMethod != null &&
    data.startupMethod.keepMenuOpenOnFocusChange == null
  ) {
    data.startupMethod.keepMenuOpenOnFocusChange =
      DefaultSettings.startupMethod.keepMenuOpenOnFocusChange
    console.debug(
      "migrate 1.1.0: added startupMethod.keepMenuOpenOnFocusChange",
    )
  }
  return data
}
