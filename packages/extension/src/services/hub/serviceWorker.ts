import {
  NEW_HUB_URL,
  OPTION_PAGE_PATH,
  COMMAND_SOURCE_TYPE,
  SCREEN,
} from "@/const"
import { Ipc, TabCommand } from "@/services/ipc"
import { openOptionPage } from "@/services/chrome"
import {
  OPTION_OPEN_SOURCE,
  recordOptionOpenSource,
} from "@/services/optionOpenSource"
import { openOptionPageFrom } from "@/services/optionOpenSource/serviceWorker"
import type { Sender, ConfirmCommandUpdateProps } from "@/services/ipc"
import { Storage, LOCAL_STORAGE_KEY } from "@/services/storage"
import type { SubmitCommandInput } from "@/services/hubShare"
import { isHubRegistered } from "@/services/hubShare"
import type { HubUser, CommandFromHub, SelectionCommand } from "@/types"
import { Settings } from "@/services/settings/settings"
import {
  ANALYTICS_EVENTS,
  sendEvent,
  getOrCreateClientId,
  getHubAddEvent,
} from "@/services/analytics"
import { PopupOption } from "@/services/option/defaultSettings"
import { ensureIconsCached } from "@/services/iconCache"
import { isUrl } from "@/lib/url"
import { generateId } from "@/lib/utils"
import {
  isSearchCommand,
  isPageActionCommand,
  isAiPromptCommand,
} from "@/lib/commandGuards"
import { toSyncInstalledCommand } from "@/services/hub/installedCommands"
import { isHubOrigin } from "@/services/hub/hubOrigin"
import {
  applyHubContent,
  calcContentHash,
  isLocallyModified,
  parseContentUpdatedAt,
  stampForHub,
  type HubContentStamp,
} from "@/services/hub/commandContent"

const RETRY_INTERVAL_MS = 200
const MAX_RETRIES = 20 // 4 seconds
const SHARE_ACK_TIMEOUT_MS = 10_000
const EDIT_CONNECT_TIMEOUT_MS = 10_000
const EDIT_COMMAND_ACK_TIMEOUT_MS = 10_000
const PUSH_EDIT_CONNECT_TIMEOUT_MS = 10_000

/**
 * Saves the content stamp of a command that was sent to the Hub, so that the
 * local command matches what the Hub now distributes.
 */
async function saveHubContentStamp(
  id: string,
  stamp: HubContentStamp,
): Promise<void> {
  const commands = await Storage.getCommands()
  const current = commands.find((c) => c.id === id)
  if (!current) return
  await Storage.updateCommands([{ ...current, ...stamp }])
}

export const shareCommandToHub = (
  param: SubmitCommandInput,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  let tabId: number | undefined
  let onPortConnect: ((port: chrome.runtime.Port) => void) | undefined
  let ackTimeout: ReturnType<typeof setTimeout> | undefined
  let cleanupPort: (() => void) | undefined

  const stopListening = () => {
    clearTimeout(ackTimeout)
    if (onPortConnect) {
      chrome.runtime.onConnectExternal.removeListener(onPortConnect)
      onPortConnect = undefined
    }
  }

  const share = async () => {
    try {
      const registered = await isHubRegistered()
      if (!registered) {
        // Users who have never signed in to the hub have no account to
        // share into yet. Send them to sign up instead of the dashboard,
        // which would otherwise just bounce them to the login screen.
        // The "hub-share" port handshake below is only implemented on the
        // dashboard page, so it can't succeed here and is skipped.
        const signupUrl = `${NEW_HUB_URL}/auth/signup`
        const tab = await new Promise<chrome.tabs.Tab>((resolve) =>
          chrome.tabs.create({ url: signupUrl }, resolve),
        )
        response(!!tab?.id)
        return
      }

      // The extension decides contentUpdatedAt when it sends content to the Hub.
      const { command: stampedParam, stamp } = stampForHub(param)
      let currentParam = stampedParam
      let idRegenerateCount = 0
      const MAX_ID_REGENERATE = 3

      let updatingId = false

      onPortConnect = (port) => {
        if (
          port.name !== "hub-share" ||
          !tabId ||
          port.sender?.tab?.id !== tabId
        )
          return

        // A remount can open a replacement before the old port disconnects.
        cleanupPort?.()
        let retries = 0
        const cleanup = () => {
          clearInterval(timer)
          port.onMessage.removeListener(onMessage)
          port.onDisconnect.removeListener(cleanup)
          cleanupPort = undefined
        }
        cleanupPort = cleanup

        const send = () => {
          try {
            port.postMessage({ type: "share-command", command: currentParam })
          } catch (err) {
            // The port can close before onDisconnect is delivered.
            cleanup()
            console.warn("[shareCommandToHub] Failed to send command:", err)
          }
        }

        const onMessage = async (msg: unknown) => {
          if (cleanupPort !== cleanup || updatingId) return
          const type = (msg as { type?: string })?.type

          if (type === "share-command-ack") {
            const ack = msg as { type: string; errorCode?: string }

            if (
              ack.errorCode === "DUPLICATE_COMMAND_ID" &&
              idRegenerateCount < MAX_ID_REGENERATE
            ) {
              idRegenerateCount++
              updatingId = true

              const oldId = currentParam.id
              const newId = generateId()

              try {
                await Settings.updateCommandId(oldId, newId)
              } catch (err) {
                console.error(
                  "[shareCommandToHub] Failed to update command ID:",
                  err,
                )
                stopListening()
                cleanupPort?.()
                return
              } finally {
                updatingId = false
              }

              currentParam = { ...currentParam, id: newId }
              if (cleanupPort === cleanup) send()
              return
            }

            stopListening()
            clearInterval(timer)
            // Keep the acknowledged port until the user submits the command.
            if (ack.errorCode) cleanup()
            return
          }

          if (type === "share-command-submitted") {
            stopListening()
            cleanup()
            saveHubContentStamp(currentParam.id, stamp).catch((err) => {
              console.error(
                "[shareCommandToHub] Failed to save content stamp:",
                err,
              )
            })
            Storage.set(LOCAL_STORAGE_KEY.HUB_SHARED_AT, Date.now()).catch(
              (err) => {
                console.error(
                  "[shareCommandToHub] Failed to update hubSharedAt:",
                  err,
                )
              },
            )
          }
        }
        port.onMessage.addListener(onMessage)
        port.onDisconnect.addListener(cleanup)

        // Post the command repeatedly until ack is received or max retries exceeded
        const timer = setInterval(() => {
          if (updatingId) return
          retries++
          if (retries > MAX_RETRIES) {
            cleanup()
            console.error(
              "[Hub] Hub page did not respond to share-command in time.",
            )
            return
          }
          send()
        }, RETRY_INTERVAL_MS)
      }
      chrome.runtime.onConnectExternal.addListener(onPortConnect)

      const hubUrl = `${NEW_HUB_URL}/${param.locale}/dashboard/mycommands`
      const tab = await new Promise<chrome.tabs.Tab>((resolve) =>
        chrome.tabs.create({ url: hubUrl }, resolve),
      )
      if (!tab?.id) {
        stopListening()
        response(false)
        return
      }
      tabId = tab.id
      // Reconnecting must not extend the overall handshake deadline.
      ackTimeout = setTimeout(() => {
        stopListening()
        cleanupPort?.()
      }, SHARE_ACK_TIMEOUT_MS)

      response(true)
    } catch (err) {
      stopListening()
      console.error("[ShareCommandToHub] Failed to open hub tab:", err)
      response(false)
    }
  }
  share()
  return true
}

type EditSession = {
  hubTabId: number
  editTabId: number | undefined
  hubEditPort: chrome.runtime.Port | undefined
  ackTimeout: ReturnType<typeof setTimeout> | undefined
  ackListener: ((msg: unknown) => void) | undefined
  pendingResponse: ((res: unknown) => void) | undefined
  cancelConnectWait: () => void
}

let _editSession: EditSession | undefined

export function resetEditSession(): void {
  _editSession = undefined
}

const cancelEditSession = () => {
  const session = _editSession
  if (!session) return
  _editSession = undefined
  session.cancelConnectWait()
  if (session.ackTimeout) clearTimeout(session.ackTimeout)
  if (session.ackListener && session.hubEditPort) {
    session.hubEditPort.onMessage.removeListener(session.ackListener)
  }
  session.pendingResponse?.(false)
  if (session.editTabId != null) chrome.tabs.remove(session.editTabId)
}

export const editCommandToHub = (
  param: SubmitCommandInput,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  const session = _editSession
  if (!session?.hubEditPort) {
    console.error("[editCommandToHub] No hub-edit port available.")
    response(false)
    return true
  }
  if (session.pendingResponse) {
    console.error(
      "[editCommandToHub] Previous edit-command request is pending.",
    )
    response(false)
    return true
  }

  const { command: stampedParam, stamp } = stampForHub(param)
  session.hubEditPort.postMessage({
    type: "edit-command",
    command: stampedParam,
  })

  session.pendingResponse = response
  session.ackListener = function onMsg(msg: unknown) {
    if ((msg as { type?: string })?.type !== "edit-command-ack") return

    if (session.ackTimeout) clearTimeout(session.ackTimeout)
    session.hubEditPort?.onMessage.removeListener(onMsg)
    _editSession = undefined

    const { editTabId, hubTabId } = session
    const { locale: _locale, targetUrl: _targetUrl, ...rest } = param
    const commandToStore = { ...rest, ...stamp }

    Storage.updateCommands([commandToStore])
      .then(() => response(true))
      .catch((err) => {
        console.error("[editCommandToHub] Failed to update local command:", err)
        response(false)
      })
      .finally(() => {
        if (editTabId != null) chrome.tabs.remove(editTabId)
        if (hubTabId != null) chrome.tabs.update(hubTabId, { active: true })
      })
  }
  session.hubEditPort.onMessage.addListener(session.ackListener)
  session.ackTimeout = setTimeout(() => {
    console.error(
      "[editCommandToHub] Hub did not acknowledge edit-command in time.",
    )
    cancelEditSession()
  }, EDIT_COMMAND_ACK_TIMEOUT_MS)

  return true
}

/**
 * Builds a command from the JSON sent by the Hub (AddCommand / UpdateCommand).
 * Returns null if the payload is not a supported command type.
 */
function buildCommandFromHub(value: unknown) {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return null
  }
  const parsed = value as Record<string, unknown>
  const isSearch = isSearchCommand(parsed)
  const isPageAction = isPageActionCommand(parsed)
  const isAiPrompt = isAiPromptCommand(parsed)
  console.debug("[buildCommandFromHub] Parsed:", {
    isSearch,
    isPageAction,
    isAiPrompt,
    id: parsed?.id,
  })

  const sourceType = parsed.sourceType
  const sourceId = parsed.sourceId
  const normalizedSourceType = Object.values(COMMAND_SOURCE_TYPE).includes(
    sourceType as COMMAND_SOURCE_TYPE,
  )
    ? (sourceType as COMMAND_SOURCE_TYPE)
    : undefined
  const sourceInfo = {
    sourceType: normalizedSourceType,
    sourceId: typeof sourceId === "string" ? sourceId : undefined,
  }

  const cmd = isSearch
    ? {
        id: parsed.id,
        title: parsed.title,
        searchUrl: parsed.searchUrl,
        iconUrl: parsed.iconUrl,
        ...sourceInfo,
        openMode: parsed.openMode,
        openModeSecondary: parsed.openModeSecondary,
        spaceEncoding: parsed.spaceEncoding,
        popupOption: PopupOption,
      }
    : isAiPrompt
      ? {
          id: parsed.id,
          title: parsed.title,
          iconUrl: parsed.iconUrl,
          ...sourceInfo,
          openMode: parsed.openMode,
          aiPromptOption: parsed.aiPromptOption,
          popupOption: PopupOption,
        }
      : isPageAction
        ? {
            id: parsed.id,
            title: parsed.title,
            iconUrl: parsed.iconUrl,
            ...sourceInfo,
            openMode: parsed.openMode,
            pageActionOption: parsed.pageActionOption,
            popupOption: PopupOption,
          }
        : null
  if (!cmd) return null

  return {
    ...cmd,
    contentUpdatedAt: parseContentUpdatedAt(parsed.contentUpdatedAt),
  } as SelectionCommand
}

export async function handleAddCommand(
  command: string,
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    const parsed = JSON.parse(command)
    const built = buildCommandFromHub(parsed)
    if (!built) {
      console.error("[handleAddCommand] invalid command", command)
      sendResponse({ result: false, error: "Invalid command format" })
      return
    }
    // Remember the received content to detect local edits on a later update.
    const cmd = { ...built, contentHash: calcContentHash(built) }

    await Settings.addCommands([cmd])
    console.debug("[handleAddCommand] Saved command id:", cmd.id)
    // Not awaited: a slow icon host must not delay the response to the Hub.
    // If the service worker stops before the download ends, the icon is
    // cached on the next save of the settings on the options page; until then
    // the menu shows the original URL.
    if (isUrl(cmd.iconUrl)) {
      ensureIconsCached([cmd.iconUrl]).catch((error) => {
        console.warn("[handleAddCommand] Failed to cache the icon", error)
      })
    }
    await sendEvent(
      getHubAddEvent(cmd.openMode),
      {
        event_label: cmd.openMode,
        source_type: cmd.sourceType,
        source_id: cmd.sourceId,
      },
      SCREEN.COMMAND_HUB,
    )
    const clientId = await getOrCreateClientId()
    sendResponse({ result: true, install_id: clientId })
  } catch (err) {
    console.error("[handleAddCommand] Failed:", err)
    sendResponse({
      result: false,
      error: (err as Error)?.message ?? "Unknown error",
    })
  }
}

/**
 * Replaces the content of an installed command with the latest one from the
 * Hub. Local settings (folder, popup size, shortcuts, etc.) are kept, while
 * the source info is reset to the one sent by the Hub. If the command was
 * edited locally, the user is asked to confirm the overwrite in the Hub tab
 * first.
 */
export async function handleUpdateCommand(
  command: string,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    const parsed = JSON.parse(command)
    const incoming = buildCommandFromHub(parsed)
    if (!incoming) {
      console.error("[handleUpdateCommand] invalid command", command)
      sendResponse({ result: false, error: "Invalid command format" })
      return
    }

    const findCommand = async () =>
      (await Storage.getCommands()).find((c) => c.id === incoming.id) as
        SelectionCommand | undefined

    let current = await findCommand()
    if (!current) {
      sendResponse({ result: false, error: "Command not found" })
      return
    }

    if (isLocallyModified(current)) {
      const tabId = sender.tab?.id
      if (tabId == null) {
        sendResponse({ result: false, error: "Invalid sender tab" })
        return
      }
      const confirmed = await Ipc.sendTab<ConfirmCommandUpdateProps, unknown>(
        tabId,
        TabCommand.confirmCommandUpdate,
        { title: current.title },
      )
      if (confirmed === false) {
        sendResponse({ result: false, cancelled: true })
        return
      }
      if (confirmed !== true) {
        // The tab could not show the dialog; never overwrite without consent.
        sendResponse({ result: false, error: "Failed to confirm overwrite" })
        return
      }
      // Reload: the command may have changed while the dialog was open (e.g.
      // folder or popup size edited in the options page). Applying the update
      // to the stale copy would silently roll those changes back.
      current = await findCommand()
      if (!current) {
        sendResponse({ result: false, error: "Command not found" })
        return
      }
    }

    const updated = applyHubContent(current, incoming)
    await Storage.updateCommands([updated])
    console.debug("[handleUpdateCommand] Updated command id:", updated.id)
    sendResponse({ result: true })
  } catch (err) {
    console.error("[handleUpdateCommand] Failed:", err)
    sendResponse({
      result: false,
      error: (err as Error)?.message ?? "Unknown error",
    })
  }
}

export async function handleDeleteCommand(
  id: string,
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    const current = await Storage.getCommands()
    const commandToRemove = current.find((c) => c.id === id)
    if (!commandToRemove) {
      sendResponse({ result: false, error: "Command not found" })
      return
    }
    const newCommands = current.filter((c) => c.id !== id)
    await Storage.setCommands(newCommands)
    await sendEvent(
      ANALYTICS_EVENTS.COMMAND_REMOVE,
      { event_label: commandToRemove.openMode },
      SCREEN.COMMAND_HUB,
    )
    sendResponse({ result: true })
  } catch (err) {
    console.error("[handleDeleteCommand] Failed:", err)
    sendResponse({
      result: false,
      error: (err as Error)?.message ?? "Unknown error",
    })
  }
}

export function handleEditCommand(
  id: string,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean {
  if (sender.tab?.id === undefined) {
    sendResponse({ result: false, error: "Invalid sender tab" })
    return false
  }

  // Cancel any in-progress session; the new request takes over (last-write-wins).
  // Its edit tab is being closed, so it must not be reused for this request.
  const closingTabId = _editSession?.editTabId
  cancelEditSession()

  const newSession: EditSession = {
    hubTabId: sender.tab.id,
    editTabId: undefined,
    hubEditPort: undefined,
    ackTimeout: undefined,
    ackListener: undefined,
    pendingResponse: undefined,
    cancelConnectWait: () => {},
  }
  _editSession = newSession

  let connectTimeout: ReturnType<typeof setTimeout> | undefined
  const cleanupHubEditConnectListener = () => {
    if (connectTimeout) {
      clearTimeout(connectTimeout)
      connectTimeout = undefined
    }
    chrome.runtime.onConnectExternal.removeListener(onHubEditConnect)
  }
  newSession.cancelConnectWait = cleanupHubEditConnectListener

  const onHubEditConnect = (port: chrome.runtime.Port) => {
    if (port.name !== "hub-edit") return
    if (port.sender?.tab?.id !== newSession.hubTabId) return
    if (!isHubOrigin(port.sender?.origin)) return
    cleanupHubEditConnectListener()
    newSession.hubEditPort = port
    port.onDisconnect.addListener(() => {
      if (newSession.pendingResponse) {
        if (newSession.ackTimeout) clearTimeout(newSession.ackTimeout)
        if (newSession.ackListener) {
          port.onMessage.removeListener(newSession.ackListener)
        }
        newSession.pendingResponse(false)
        newSession.pendingResponse = undefined
      }
      if (_editSession === newSession) _editSession = undefined
      newSession.hubEditPort = undefined
    })
  }
  chrome.runtime.onConnectExternal.addListener(onHubEditConnect)
  connectTimeout = setTimeout(() => {
    cleanupHubEditConnectListener()
    if (_editSession === newSession) _editSession = undefined
  }, EDIT_CONNECT_TIMEOUT_MS)

  const failToOpen = () => {
    cleanupHubEditConnectListener()
    if (_editSession === newSession) _editSession = undefined
    sendResponse({ result: false, error: "Failed to create edit tab" })
  }

  void recordOptionOpenSource(OPTION_OPEN_SOURCE.HUB_EDIT)
  openOptionPage(
    `${OPTION_PAGE_PATH}?editCommand=${encodeURIComponent(id)}&syncHub=1#commands`,
    closingTabId,
  )
    .then(({ tab, created }) => {
      if (_editSession !== newSession) {
        if (created && tab?.id != null) chrome.tabs.remove(tab.id)
        sendResponse({ result: false, error: "Edit session timed out" })
        return
      }
      if (tab?.id == null) {
        failToOpen()
        return
      }
      // Close the tab after editing only if it was opened for this edit, so
      // that an options page the user already had open is kept.
      if (created) newSession.editTabId = tab.id
      sendResponse({ result: true })
    })
    .catch((err) => {
      console.error("[handleEditCommand] Failed to open options page:", err)
      failToOpen()
    })
  return true
}

export async function handleRequestInstalledCommand(
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    const commands = await Storage.getCommands()
    sendResponse(toSyncInstalledCommand(commands))
  } catch (err) {
    console.error("[handleRequestInstalledCommand] Failed:", err)
    sendResponse(toSyncInstalledCommand([]))
  }
}

/**
 * Reads the claims of a JWT without verifying its signature.
 *
 * The token comes from the Hub page (the sender origin is checked), and the
 * claims are used only to show who is signed in, so no verification is needed.
 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const payload = token.split(".")[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
    const claims = JSON.parse(new TextDecoder().decode(bytes))
    return claims !== null && typeof claims === "object" ? claims : null
  } catch {
    return null
  }
}

/**
 * Key under which older versions of the extension persisted their own copy of
 * the Supabase session (`sb-<project-ref>-auth-token`).
 */
const LEGACY_AUTH_SESSION_KEY = /^sb-.+-auth-token$/

/**
 * Removes the Supabase session that older versions of the extension stored.
 *
 * The extension no longer holds Hub tokens: refreshing a copy of the Hub's
 * session here rotated the refresh token and signed the user out of the Hub.
 * The stored entry may hold the only valid refresh token, so it is removed on
 * every Chrome version: chrome.storage.local.getKeys() is used where available
 * (Chrome 130+), and all items are read to list the keys on older versions.
 * Reading all items is costly, so this runs once per update (onInstalled),
 * not on every service worker start.
 */
export async function removeLegacyAuthSession(): Promise<void> {
  try {
    const keys =
      typeof chrome.storage.local.getKeys === "function"
        ? await chrome.storage.local.getKeys()
        : Object.keys(await chrome.storage.local.get(null))
    const legacyKeys = keys.filter((key) => LEGACY_AUTH_SESSION_KEY.test(key))
    if (legacyKeys.length > 0) await chrome.storage.local.remove(legacyKeys)
  } catch (err) {
    console.error("[removeLegacyAuthSession] Failed:", err)
  }
}

/**
 * Called by the Hub when the user is signed in there.
 *
 * Only the user info is kept. The tokens are not stored: the Hub is the single
 * owner of the session, and the extension calls the Hub API with the Hub's
 * cookies instead (see fetchMyCommandIds).
 */
export async function handleSetSession(
  access_token: string,
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    const claims = decodeJwtPayload(access_token)
    const id = claims?.sub
    if (typeof id !== "string" || !id) {
      sendResponse({ result: false, error: "Invalid access token" })
      return
    }
    const hubUser: HubUser = {
      id,
      name: typeof claims?.email === "string" ? claims.email : "",
      image: "",
    }
    await Storage.set(LOCAL_STORAGE_KEY.HUB_USER, hubUser)
    // Once authenticated, remember it permanently (not cleared on sign-out)
    // so the extension can tell "signed up before" apart from "signed in now".
    await Storage.set(LOCAL_STORAGE_KEY.HUB_REGISTERED, true)
    sendResponse({ result: true })
  } catch (err) {
    console.error("[handleSetSession] Failed:", err)
    sendResponse({
      result: false,
      error: (err as Error)?.message ?? "Unknown error",
    })
  }
}

/**
 * Called by the Hub when the user is not signed in there (signed out, or the
 * session has expired). Only the local login state is cleared: the session
 * itself is owned by the Hub, so nothing is revoked on the auth server.
 */
export async function handleClearSession(
  sendResponse: (response?: unknown) => void,
): Promise<void> {
  try {
    await Storage.set(LOCAL_STORAGE_KEY.HUB_USER, null)
    sendResponse({ result: true })
  } catch (err) {
    console.error("[handleClearSession] Failed:", err)
    sendResponse({
      result: false,
      error: (err as Error)?.message ?? "Unknown error",
    })
  }
}

function onMessageExternal(
  message: Record<string, unknown>,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
): boolean {
  const { action, command, id } = message ?? {}
  console.debug("[onMessageExternal] Received message:", message)
  if (!isHubOrigin(sender.origin)) {
    console.warn(
      `[onMessageExternal] Origin mismatch — received: "${sender.origin}", expected: "${NEW_HUB_URL}"`,
    )
    return false
  }
  console.debug("[onMessageExternal] Origin OK, action:", action)

  if (action === "Ping") {
    sendResponse({ result: true })
    return false
  }

  if (action === "OpenOptionsPage") {
    openOptionPageFrom(OPTION_OPEN_SOURCE.HUB)
      .catch((e) => console.error("Failed to open option page", e))
      .finally(() => {
        sendResponse({ result: true })
      })
    return true
  }

  if (action === "AddCommand" && typeof command === "string") {
    handleAddCommand(command, sendResponse).catch((err) => {
      console.error("[onMessageExternal] AddCommand failed:", err)
      sendResponse({ result: false, error: err?.message ?? "Unknown error" })
    })
    return true
  }

  if (action === "UpdateCommand" && typeof command === "string") {
    handleUpdateCommand(command, sender, sendResponse).catch((err) => {
      console.error("[onMessageExternal] UpdateCommand failed:", err)
      sendResponse({ result: false, error: err?.message ?? "Unknown error" })
    })
    return true
  }

  if (action === "DeleteCommand" && typeof id === "string") {
    handleDeleteCommand(id, sendResponse).catch((err) => {
      console.error("[onMessageExternal] DeleteCommand failed:", err)
      sendResponse({ result: false, error: err?.message ?? "Unknown error" })
    })
    return true
  }

  if (action === "EditCommand" && typeof id === "string") {
    return handleEditCommand(id, sender, sendResponse)
  }

  if (action === "RequestInstalledCommand") {
    handleRequestInstalledCommand(sendResponse).catch((err) => {
      console.error("[onMessageExternal] RequestInstalledCommand failed:", err)
      sendResponse(toSyncInstalledCommand([]))
    })
    return true
  }

  if (action === "SetSession") {
    // The Hub also sends refresh_token for older extension versions; it is
    // intentionally ignored here.
    const { access_token } = message
    if (typeof access_token !== "string") {
      return false
    }
    handleSetSession(access_token, sendResponse).catch((err) => {
      console.error("[onMessageExternal] SetSession failed:", err)
      sendResponse({ result: false, error: err?.message ?? "Unknown error" })
    })
    return true
  }

  // ClearHubUser: sent by the Hub when it has no session on page load.
  // It is separate from ClearSession because older extension versions
  // revoke the session on the auth server on ClearSession.
  if (action === "ClearSession" || action === "ClearHubUser") {
    handleClearSession(sendResponse).catch((err) => {
      console.error("[onMessageExternal] ClearSession failed:", err)
      sendResponse({ result: false, error: err?.message ?? "Unknown error" })
    })
    return true
  }

  return false
}

export function initHubExternalListener(): void {
  console.debug(
    "[initHubExternalListener] Registering onMessageExternal listener, hub URL:",
    NEW_HUB_URL,
  )
  chrome.runtime.onMessageExternal.addListener(onMessageExternal)
}

export const pushEditToHub = (
  param: SubmitCommandInput,
  _: Sender,
  response: (res: unknown) => void,
): boolean => {
  let tabId: number | undefined
  let connectTimeout: ReturnType<typeof setTimeout> | undefined
  let onPortConnect: ((port: chrome.runtime.Port) => void) | undefined
  let connected = false
  // Cleanup functions of the ports that are still being retried.
  const portCleanups = new Set<() => void>()
  const { command: stampedParam, stamp } = stampForHub(param)

  const stopListening = () => {
    if (connectTimeout) clearTimeout(connectTimeout)
    if (onPortConnect)
      chrome.runtime.onConnectExternal.removeListener(onPortConnect)
  }

  const cleanup = () => {
    stopListening()
    Array.from(portCleanups).forEach((cleanupPort) => cleanupPort())
  }

  const push = async () => {
    try {
      // The Hub may open more than one hub-edit port and immediately drop some
      // of them (e.g. when its connecting effect runs twice), so keep accepting
      // ports until one of them acknowledges instead of binding to the first.
      onPortConnect = function portConnect(port: chrome.runtime.Port) {
        if (port.name !== "hub-edit") return
        if (port.sender?.tab?.id !== tabId) return
        if (!isHubOrigin(port.sender?.origin)) return

        connected = true
        let retries = 0

        const cleanupPort = () => {
          clearInterval(timer)
          port.onMessage.removeListener(onAck)
          port.onDisconnect.removeListener(cleanupPort)
          portCleanups.delete(cleanupPort)
        }

        const onAck = (msg: unknown) => {
          if ((msg as { type?: string })?.type === "edit-command-ack") {
            cleanup()
            saveHubContentStamp(param.id, stamp).catch((err) => {
              console.error(
                "[pushEditToHub] Failed to save content stamp:",
                err,
              )
            })
          }
        }
        port.onMessage.addListener(onAck)
        // Stop posting to a port the Hub has closed; posting to it would throw.
        port.onDisconnect.addListener(cleanupPort)
        portCleanups.add(cleanupPort)

        // Post the command repeatedly until ack is received or max retries exceeded
        const timer = setInterval(() => {
          retries++
          if (retries > MAX_RETRIES) {
            cleanupPort()
            console.error(
              "[pushEditToHub] Hub did not respond to edit-command in time.",
            )
            return
          }
          port.postMessage({ type: "edit-command", command: stampedParam })
        }, RETRY_INTERVAL_MS)
      }

      chrome.runtime.onConnectExternal.addListener(onPortConnect)
      connectTimeout = setTimeout(() => {
        // Stop accepting new ports; ports already connected keep retrying.
        stopListening()
        if (!connected) {
          console.error("[pushEditToHub] Hub did not connect in time.")
        }
      }, PUSH_EDIT_CONNECT_TIMEOUT_MS)

      const tab = await new Promise<chrome.tabs.Tab>((resolve) =>
        chrome.tabs.create(
          {
            url: `${NEW_HUB_URL}/${param.locale}/dashboard/mycommands?id=${encodeURIComponent(param.id)}`,
          },
          resolve,
        ),
      )

      if (!tab?.id) {
        cleanup()
        response(false)
        return
      }
      tabId = tab.id
      response(true)
    } catch (err) {
      cleanup()
      console.error("[pushEditToHub] Failed:", err)
      response(false)
    }
  }

  push()
  return true
}

/**
 * Fetches the IDs of the commands the user has shared to the Hub.
 *
 * The request is authenticated with the Hub's own session cookies, so the Hub
 * stays the only one that refreshes the session. A 401 means the user is no
 * longer signed in to the Hub, so the local login state is cleared to match.
 */
async function fetchMyCommandIds(): Promise<string[]> {
  try {
    const userBefore = await Storage.get<HubUser | null>(
      LOCAL_STORAGE_KEY.HUB_USER,
    )
    const res = await globalThis.fetch(`${NEW_HUB_URL}/api/me/commands`, {
      credentials: "include",
    })
    if (res.status === 401) {
      // Clear only if the login state has not changed while the request was in
      // flight, so a stale 401 does not undo a SetSession that arrived meanwhile.
      const userNow = await Storage.get<HubUser | null>(
        LOCAL_STORAGE_KEY.HUB_USER,
      )
      if (userNow?.id === userBefore?.id) {
        await Storage.set(LOCAL_STORAGE_KEY.HUB_USER, null)
      }
      return []
    }
    if (!res.ok) return []
    const raw = (await res.json()).commands as CommandFromHub[]
    if (!Array.isArray(raw)) return []
    return raw
      .filter(
        (c) =>
          typeof c === "object" &&
          c !== null &&
          typeof (c as { id?: unknown }).id === "string",
      )
      .map((c) => c.id)
  } catch (err) {
    console.error("[fetchMyCommandIds] Failed:", err)
    return []
  }
}

export const getSharedCommandIds = (
  _: unknown,
  __: Sender,
  response: (res: unknown) => void,
): boolean => {
  fetchMyCommandIds()
    .then((ids) => response(ids))
    .catch(() => response([]))
  return true
}
