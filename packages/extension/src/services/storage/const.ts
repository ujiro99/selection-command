export enum STORAGE_KEY {
  USER = 0,
  COMMAND_COUNT = 2,
  USER_STATS = 3,
  SHORTCUTS = 4,
  SYNC_COMMAND_METADATA = 5,
  /**
   * The user's choices on sending data (selection-command-hub#393). Kept
   * apart from the user settings, so import, export, reset and backups,
   * which handle the user settings, never change them.
   */
  PRIVACY = 6,
}

export enum LOCAL_STORAGE_KEY {
  CACHES = "caches",
  CLIENT_ID = "clientId",
  /** No longer used: stars moved to the Hub. Kept to remove the stored data. */
  STARS = "stars",
  MIGRATION_STATUS = "migrationStatus",
  LOCAL_COMMAND_METADATA = "localCommandMetadata",
  GLOBAL_COMMAND_METADATA = "globalCommandMetadata",
  COMMANDS_BACKUP = "commandsBackup",
  DAILY_COMMANDS_BACKUP = "dailyCommandsBackup",
  WEEKLY_COMMANDS_BACKUP = "weeklyCommandsBackup",
  HUB_USER = "hubUser",
  HUB_SHARED_AT = "hubSharedAt",
  HUB_REGISTERED = "hubRegistered",
  EXPERIMENTS = "experiments",
  SIDE_PANEL_DIRECT_URL = "sidePanelDirectUrl",
  EXCHANGE_RATES = "exchangeRates",
  // The version the extension was installed with on this device. Tells an
  // install of the version that stopped saving the defaults on install from
  // the installs before settings were saved on install at all (#542, #619).
  INSTALLED_VERSION = "installedVersion",
  /** See IconColorAnswers. Written only by the service worker (#675). */
  ICON_COLOR_ANSWERS = "iconColorAnswers",
  // When the extension was installed on this device (epoch ms). Saved only
  // on install, so it is missing for installs made before it was added.
  INSTALLED_AT = "installedAt",
  // Whether the options page has been opened on this device.
  OPTION_PAGE_OPENED = "optionPageOpened",
  /**
   * Whether the Translator API of each language pair is slow, e.g.
   * { "en>ja": true }, so that a new page or window starts from it.
   */
  SLOW_TRANSLATORS = "slowTranslators",
}

export enum SESSION_STORAGE_KEY {
  SERVICE_WORKER_DATA = "serviceWorkerData",
  SESSION_DATA = "sessionData",
  MESSAGE_QUEUE = "messageQueue",
  TMP_CAPTURES = "tmpCaptures",
  PA_RECORDING = "pageActionRecording",
  PA_RUNNING = "pageActionRunning",
  PA_CONTEXT = "pageActionContext",
  PA_RECORDER_OPTION = "pageActionRecorderOption",
  PA_SIDE_PANEL_PENDING = "pageActionSidePanelPending",
  SIDE_PANEL_HOST_TABS = "sidePanelHostTabs",
  DEV_TOOLS_ENABLED = "devToolsEnabled",
  HOVER_CARD_WINDOW = "hoverCardWindow",
  HOVER_CARD_HOVER_WINDOW = "hoverCardHoverWindow",
  EXCHANGE_RATES_FAILED_AT = "exchangeRatesFailedAt",
  // How the options page is about to be opened, read by the page on load.
  // See services/optionOpenSource.ts.
  OPTION_OPEN_SOURCE = "optionOpenSource",
  // When text was last selected, and the menu last shown, on a web page
  // (epoch ms). See services/selectionActivity.ts.
  LAST_SELECTED_AT = "lastSelectedAt",
  LAST_MENU_SHOWN_AT = "lastMenuShownAt",
}

export type KEY =
  | STORAGE_KEY
  | LOCAL_STORAGE_KEY
  | SESSION_STORAGE_KEY
  | CMD_KEY
  | CMD_LOCAL_KEY
  | string

export const CMD_PREFIX = "cmd-"

export type CMD_KEY = `${typeof CMD_PREFIX}${number}`
export type CMD_LOCAL_KEY = `${typeof CMD_PREFIX}local-${number}`
