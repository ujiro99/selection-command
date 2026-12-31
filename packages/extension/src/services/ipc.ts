import { Storage } from "@/services/storage"
import { ServiceWorkerData } from "@/services/serviceWorkerData"
import { SESSION_STORAGE_KEY } from "@/services/storage/const"
import { PAGE_ACTION_OPEN_MODE } from "@/const"
import type { PageActionStep, UserVariable } from "@/types"
import type { PageAction } from "@/services/pageAction/pageActionTypes"
import { isServiceWorker } from "@/lib/utils"
import { isChromeWebStoreUrl } from "@/lib/url"

// Constants for connection
const CONNECTION_TIMEOUT = 3000
const CONNECTION_CHECK_INTERVAL = 50
export const CONNECTION_APP = "app"

export type IpcSendOptions = {
  /**
   * Rejects with IpcTimeoutError when no response arrives within this many
   * milliseconds. Without it, a message the receiver never answers (e.g. a
   * listener that keeps the channel open) leaves the caller waiting forever.
   */
  timeoutMs?: number
}

/** Thrown by Ipc.send when the response does not arrive in time. */
export class IpcTimeoutError extends Error {
  constructor(command: string, timeoutMs: number) {
    super(`IPC response timed out after ${timeoutMs}ms: ${command}`)
    this.name = "IpcTimeoutError"
  }
}

/**
 * Thrown when no callback of the command has responded or will respond, so
 * waiting longer cannot produce a response.
 */
export class IpcNoReplyError extends Error {
  constructor(command: string) {
    super(`IPC command got no reply: ${command}`)
    this.name = "IpcNoReplyError"
  }
}

const withTimeout = <R>(
  command: string,
  request: Promise<R>,
  timeoutMs?: number,
): Promise<R> => {
  if (timeoutMs == null) return request
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new IpcTimeoutError(command, timeoutMs)),
      timeoutMs,
    )
  })
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer))
}

export enum ServiceWorkerCommand {
  connected = "connected",
  openPopup = "openPopup",
  openPopups = "openPopups",
  openPopupAndClick = "openPopupAndClick",
  openTab = "openTab",
  openTabs = "openTabs",
  openSidePanel = "openSidePanel",
  closeSidePanel = "closeSidePanel",
  navigateSidePanel = "navigateSidePanel",
  sidePanelRelayFallback = "sidePanelRelayFallback",
  registerSidePanelHostTab = "registerSidePanelHostTab",
  openOption = "openOption",
  openShortcuts = "openShortcuts",
  addPageRule = "addPageRule",
  execApi = "execApi",
  canOpenInTab = "canOpenInTab",
  openInTab = "openInTab",
  getPopupKeepOpen = "getPopupKeepOpen",
  setPopupKeepOpen = "setPopupKeepOpen",
  onHidden = "onHidden",
  getTabId = "getTabId",
  getActiveTabId = "getActiveTabId",
  getZoom = "getZoom",
  closeTab = "closeTab",
  resolveIconColors = "resolveIconColors",
  openHoverCardWindow = "openHoverCardWindow",
  showHoverWindow = "showHoverWindow",
  hideHoverWindow = "hideHoverWindow",
  moveHoverWindow = "moveHoverWindow",
  hoverWindowResize = "hoverWindowResize",
  hoverWindowPointer = "hoverWindowPointer",
  promoteHoverWindow = "promoteHoverWindow",
  savePictureInPictureSize = "savePictureInPictureSize",
  fetchWiktionaryDefinition = "fetchWiktionaryDefinition",
  fetchExchangeRates = "fetchExchangeRates",
  // Visual Search
  preOpenVisualSearchSidePanel = "preOpenVisualSearchSidePanel",
  captureVisualSnapshot = "captureVisualSnapshot",
  captureRegion = "captureRegion",
  discardVisualCapture = "discardVisualCapture",
  executeVisualSearch = "executeVisualSearch",
  executeVisualSearchFromSnapshot = "executeVisualSearchFromSnapshot",
  // Hub
  shareCommandToHub = "shareCommandToHub",
  editCommandToHub = "editCommandToHub",
  pushEditToHub = "pushEditToHub",
  getSharedCommandIds = "getSharedCommandIds",
  // PageAction
  addPageAction = "addPageAction",
  updatePageAction = "updatePageAction",
  removePageAction = "removePageAction",
  resetPageAction = "resetPageAction",
  queuePageAction = "queuePageAction",
  startPageActionRecorder = "startPageActionRecorder",
  finishPageActionRecorder = "finishPageActionRecorder",
  previewPageAction = "previewPageAction",
  stopPageAction = "stopPageAction",
  openAndRunPageAction = "openAndRunPageAction",
}

export enum TabCommand {
  ping = "ping",
  connected = "connected",
  executeAction = "executeAction",
  getSelection = "getSelection",
  clickElement = "clickElement",
  closeMenu = "closeMenu",
  /**
   * The hover window closed as the window of its menu took the focus, e.g.
   * on a click on the page or on the menu.
   */
  hoverWindowDismissed = "hoverWindowDismissed",
  showReviewRequest = "showReviewRequest",
  showToast = "showToast",
  confirmCommandUpdate = "confirmCommandUpdate",
  zoomChanged = "zoomChanged",
  // PageAction
  sendWindowSize = "sendWindowSize",
  execPageAction = "execPageAction",
  // Visual Search
  startRegionSelection = "startRegionSelection",
  // Developer tools
  checkAiSelectors = "checkAiSelectors",
}

export type OpenOptionProps = {
  /** Opens the edit dialog of this command. */
  editCommandId?: string
}

/** Asks the user whether to overwrite a locally edited command. */
export type ConfirmCommandUpdateProps = {
  title: string
}

/** Notifies a tab that the browser zoom of its page has changed. */
export type ZoomChangedProps = {
  zoomFactor: number
}

export type ClickElementProps = {
  selector: string
}

/**
 * One icon whose recoloring decision the service worker resolves.
 * `targetUrl` is the website the icon belongs to, when there is one.
 */
export type IconColorQuery = {
  url?: string
  targetUrl?: string
}

export type ClipboardResult = {
  data: string | undefined
  err?: string
}

/** Environment values read in the offscreen document. */
export type EnvironmentProbeResult = {
  webdriver: boolean | null
}

export type NavigateSidePanelProps = {
  url: string
  tabId: number | null
}

export type RunPageAction = {
  tabId?: number
  openMode: PAGE_ACTION_OPEN_MODE
  steps: PageActionStep[]
  srcUrl: string
  selectedText: string
  clipboardText: string
  userVariables?: Array<UserVariable>
  pageHtml?: string
  selectionHtml?: string
  capturedImage?: PageAction.RuntimeImageInput
}

/**
 * Pending page action data for side panel execution.
 * Stored in session storage so the service worker can retrieve it when the side
 * panel content script connects via port (side panels have no tab.id).
 */
export type SidePanelPendingAction = {
  url: string
  steps: PageActionStep[]
  selectedText: string
  srcUrl: string
  clipboardText: string
  /** See UrlParam.selectionFromClipboard. */
  selectionFromClipboard?: boolean
  /** See UrlParam.clipboardForSteps. */
  clipboardForSteps?: boolean
  pageHtml?: string
  selectionHtml?: string
  capturedImage?: PageAction.RuntimeImageInput
  userVariables?: Array<UserVariable>
  /** Timestamp set when enqueued; used to expire stale unconsumed entries. */
  createdAt?: number
}

export namespace ExecPageAction {
  export type Message = {
    srcUrl: string
    selectedText: string
    clipboardText: string
    step: PageActionStep
    openMode: PAGE_ACTION_OPEN_MODE
    userVariables?: Array<UserVariable>
    pageHtml?: string
    selectionHtml?: string
    capturedImage?: PageAction.RuntimeImageInput
  }
  export type Return = {
    result: boolean
    message?: string
    /** The input step could not take its clear; apply it to the next input. */
    clearDeferred?: boolean
  }
}

export type SendWindowSize = {
  width: number
  height: number
}

/** Messages that answer a request sent over a port, matched by its id. */
export enum PortReply {
  response = "portResponse",
  noReply = "portNoReply",
}

type IpcCommand = ServiceWorkerCommand | TabCommand

type Request = {
  command: IpcCommand
  param: unknown
}

export type Message = Request & {
  tabId: number
}

export type MessageQueueCallback = (newMessage: Message | null) => void

export type Sender = chrome.runtime.MessageSender

export type IpcCallback<M = any> = (
  param: M,
  sender: chrome.runtime.MessageSender,
  response: (response?: unknown) => void,
) => boolean

/** Removes the listener registered by Ipc.addListener. */
export type IpcUnsubscribe = () => void

let onConnect: (port: chrome.runtime.Port) => void

// Whether the single chrome.runtime.onMessage listener of this context has
// been registered.
let onMessageRegistered = false

/**
 * Calls every callback registered for the command, the way
 * chrome.runtime.onMessage calls all of its listeners: only the first
 * response reaches the sender.
 * @param onNoReply - Called when no callback has responded or will respond
 * later (returned true), as onMessage closes the channel. Omit it for
 * onMessage itself, where a listener in another context may still respond.
 * @returns Whether a callback will respond later, which an onMessage
 * listener must return to keep the channel open.
 */
const dispatchToCallbacks = (
  callbacks: IpcCallback[],
  param: unknown,
  sender: chrome.runtime.MessageSender,
  response: (response?: unknown) => void,
  onNoReply?: () => void,
): boolean => {
  let responded = false
  const respondOnce = (res?: unknown) => {
    if (responded) return
    responded = true
    response(res)
  }
  let respondLater = false
  // Copy so a callback that unsubscribes does not skip the next one.
  for (const callback of [...callbacks]) {
    // Isolate each callback, as onMessage does, so one that throws does not
    // keep the others from being called.
    try {
      if (callback(param, sender, respondOnce) === true) respondLater = true
    } catch (error) {
      console.error("Ipc listener threw an error:", error)
    }
  }
  if (!respondLater && !responded) {
    // Ignore a response that arrives after the sender was told there is none.
    responded = true
    onNoReply?.()
  }
  return respondLater && !responded
}

/**
 * Looks up the callbacks of a command received from another context. Only own
 * keys count, as an inherited name such as "constructor" is not a command.
 */
const findCallbacks = (command?: string): IpcCallback[] | undefined =>
  Object.hasOwn(Ipc.listeners, command ?? "")
    ? Ipc.listeners[command as string]
    : undefined

export const Ipc = {
  init() {
    Storage.addListener(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
      (newQueue: Message[]) => {
        for (const [tabId, listeners] of Object.entries(
          Ipc.msgQueueChangedlisteners,
        )) {
          const msgs = newQueue.filter((m) => m.tabId === Number(tabId))
          if (msgs.length === 0) {
            Object.values(listeners).forEach((l) => l(null))
          } else {
            msgs.forEach((m) => listeners[m.command] && listeners[m.command](m))
          }
          newQueue = newQueue.filter((m) => m.tabId !== Number(tabId))
        }
      },
    )
  },

  async callListener<M, R>(command: IpcCommand, param?: M): Promise<R> {
    return new Promise((resolve, reject) => {
      dispatchToCallbacks(
        Ipc.listeners[command] ?? [],
        param,
        {} as chrome.runtime.MessageSender,
        (res: unknown) => resolve(res as R),
        () => reject(new IpcNoReplyError(command)),
      )
    })
  },

  async send<M = any, R = any>(
    command: IpcCommand,
    param?: M,
    options?: IpcSendOptions,
  ): Promise<R> {
    try {
      const request = isServiceWorker()
        ? this.callListener<M, R>(command, param)
        : (chrome.runtime.sendMessage({ command, param }) as Promise<R>)
      return await withTimeout(command, request, options?.timeoutMs)
    } catch (error) {
      console.error(`Failed to send message: ${command}`, error)
      return Promise.reject(error)
    }
  },

  /**
   * Connect session to the tab.
   * @param tabId - Target tab ID to connect
   * @throws {Error} When connection to the tab fails or times out
   */
  async ensureConnection(tabId: number): Promise<void> {
    try {
      // Wait for the persisted state so connectedTabs is not the empty default.
      await ServiceWorkerData.ready()
    } catch (error) {
      // Fall back to connecting; a redundant connection attempt is harmless.
      console.error("Failed to load service worker data:", error)
    }
    if (ServiceWorkerData.get()?.connectedTabs.includes(tabId)) {
      // If already connected, resolve immediately
      return
    }
    try {
      // Run both connection strategies in parallel
      await Promise.any([
        // Strategy 1: Wait for content script to initiate connection
        this._waitForContentScriptConnection(tabId),
        // Strategy 2: Service worker initiates connection (requires tab to be ready)
        this._serviceWorkerConnectionFlow(tabId),
      ])
    } catch (error) {
      console.error(`Failed to ensure connection to tab ${tabId}:`, error)
    }
  },

  /**
   * Wait for connection from content script
   * @private
   */
  async _waitForContentScriptConnection(tabId: number): Promise<string> {
    if (onConnect) chrome.runtime.onConnect.removeListener(onConnect)
    return new Promise<string>((resolve, reject) => {
      const cleanup = () => {
        if (timeout) clearTimeout(timeout)
        if (onConnect) chrome.runtime.onConnect.removeListener(onConnect)
      }

      // Handle connection from content script
      onConnect = (port: chrome.runtime.Port) => {
        if (port.name !== CONNECTION_APP || port.sender?.tab?.id !== tabId) {
          return
        }
        try {
          // console.debug("Content script connected:", port)
          port.postMessage({ command: TabCommand.connected })
          cleanup()
          resolve("from content script")
        } catch (error) {
          cleanup()
          reject(new Error(`Failed to respond to content script: ${error}`))
        }
      }

      chrome.runtime.onConnect.addListener(onConnect)

      // Set timeout for connection
      const timeout = setTimeout(() => {
        cleanup()
        reject(new Error("Timeout waiting for content script connection"))
      }, CONNECTION_TIMEOUT)
    })
  },

  /**
   * Service-worker-initiated connection flow: wait for tab ready then initiate connection
   * @private
   */
  async _serviceWorkerConnectionFlow(tabId: number): Promise<string> {
    // Wait for tab to be ready first
    await this._waitForTabReady(tabId)
    // Then initiate connection from service worker
    return await this._initiateServiceWorkerConnection(tabId)
  },

  /**
   * Wait for the tab to be in 'complete' status
   * @private
   */
  async _waitForTabReady(tabId: number): Promise<void> {
    const tab = await chrome.tabs.get(tabId)
    if (tab.status === "complete") {
      return
    }

    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        if (interval) clearInterval(interval)
        if (timeout) clearTimeout(timeout)
        if (onTabUpdated) chrome.tabs.onUpdated.removeListener(onTabUpdated)
      }

      const onTabUpdated = (id: number, info: chrome.tabs.OnUpdatedInfo) => {
        if (tabId === id && info.status === "complete") {
          cleanup()
          resolve()
        }
      }

      // Poll for tab status
      const interval = setInterval(async () => {
        try {
          const t = await chrome.tabs.get(tabId)
          if (t.status === "complete") {
            cleanup()
            resolve()
          }
        } catch (error) {
          cleanup()
          reject(new Error(`Tab ${tabId} not accessible: ${error}`))
        }
      }, CONNECTION_CHECK_INTERVAL)

      // Set timeout
      const timeout = setTimeout(() => {
        cleanup()
        reject(new Error(`Timeout waiting for tab ${tabId} to be ready`))
      }, CONNECTION_TIMEOUT)

      chrome.tabs.onUpdated.addListener(onTabUpdated)
    })
  },

  /**
   * Initiate connection from service worker to content script
   * @private
   */
  async _initiateServiceWorkerConnection(tabId: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const cleanup = () => {
        if (interval) clearInterval(interval)
        if (timeout) clearTimeout(timeout)
      }

      const ping = async () => {
        try {
          await Ipc.sendTab(tabId, TabCommand.ping)
          return true
        } catch (_e) {
          return false
        }
      }

      const interval = setInterval(async () => {
        const ret = await ping()
        if (ret) {
          cleanup()
          resolve("from service worker")
        }
      }, CONNECTION_CHECK_INTERVAL)

      // Set timeout
      const timeout = setTimeout(() => {
        cleanup()
        reject(new Error(`Timeout waiting for tab ${tabId} to be ready`))
      }, CONNECTION_TIMEOUT)
    })
  },

  /**
   * Send message to a specific tab
   * @param tabId - Target tab ID
   * @param command - Command to send
   * @param param - Parameters to send
   * @returns Response from the tab
   */
  async sendTab<M = any, R = any>(
    tabId: number,
    command: IpcCommand,
    param?: M,
  ): Promise<R> {
    type MM = { command: IpcCommand; param: M }
    const message = { command, param } as MM
    try {
      const ret = await this._sendMessageToTab(tabId, message)
      return ret as R
    } catch (error) {
      console.warn("Could not send message to tab:", error)
      return error as R
    }
  },

  /**
   * Send message to all tabs
   * @param command - Command to send
   * @param param - Parameters to send
   * @returns Array of responses from each tab
   */
  async sendAllTab(command: IpcCommand, param?: unknown): Promise<any[]> {
    const onboardingUrl = chrome.runtime.getURL("src/onboarding_page.html")
    const tabs = await chrome.tabs.query({
      url: ["http://*/*", "https://*/*", `${onboardingUrl}*`],
    })
    const ps = tabs
      .filter(
        (t) =>
          t.id != null &&
          !isChromeWebStoreUrl(t.url) &&
          t.status === "complete",
      )
      .map((tab) =>
        this._sendMessageToTab(tab.id as number, { command, param }),
      )
    return Promise.all(ps)
  },

  /**
   * Internal method to send message to a tab
   * @private
   * @param tabId - Target tab ID
   * @param message - Message to send
   * @returns Response from the tab
   * @throws {Error} When message sending fails
   */
  async _sendMessageToTab<T>(tabId: number, message: T): Promise<unknown> {
    try {
      return await chrome.tabs.sendMessage(tabId, message)
    } catch (error: any) {
      if (!error || !Object.hasOwn(error, "message")) {
        console.error("Failed to send message to tab:", tabId, error, message)
        throw error
      }
      const errorMessage = error.message || ""
      // Check if this is a bfcache-related error
      if (
        errorMessage.includes("back/forward cache") ||
        errorMessage.includes("message channel is closed")
      ) {
        console.warn(
          "Tab moved to bfcache, message channel closed:",
          tabId,
          errorMessage,
          message,
        )
        // Don't reject for bfcache errors - they are expected
        return
      }

      // Check if the receiving end doesn't exist (tab closed/navigated)
      if (errorMessage.includes("receiving end does not exist")) {
        console.warn(
          "Tab no longer exists or has navigated:",
          tabId,
          errorMessage,
          message,
        )
        return
      }
    }
  },

  /** Callbacks registered by addListener, in registration order. */
  listeners: {} as { [key: string]: IpcCallback[] },

  /**
   * Register a port for bidirectional communication with a side panel.
   * Routes incoming port messages to the same listeners registered via addListener,
   * allowing the service worker to reach side panel content scripts
   * (which cannot be reached via chrome.tabs.sendMessage).
   * @param port - The port established by chrome.runtime.connect
   */
  bridgePortToListeners(port: chrome.runtime.Port) {
    port.onMessage.addListener((msg: Record<string, unknown>) => {
      const command = msg?.command as string | undefined
      if (!command) return
      const callbacks = findCallbacks(command)
      if (!callbacks?.length) return
      const reply = (message: { command: PortReply; result?: unknown }) => {
        try {
          port.postMessage({ ...message, id: msg.id })
        } catch (e) {
          console.error("Failed to send port response:", e)
        }
      }
      dispatchToCallbacks(
        callbacks,
        msg.param,
        port.sender ?? ({} as chrome.runtime.MessageSender),
        (result: unknown) => reply({ command: PortReply.response, result }),
        () => reply({ command: PortReply.noReply }),
      )
    })
  },

  /**
   * The single chrome.runtime.onMessage listener of this context. Delivers
   * the message to the callbacks registered for its command.
   * @returns Whether a callback will respond later. false for a command with
   * no callbacks, leaving it to the listeners of other contexts.
   */
  handleMessage(
    request: Request,
    sender: chrome.runtime.MessageSender,
    response: (response?: unknown) => void,
  ): boolean {
    // do not use async/await here !
    const callbacks = findCallbacks(request?.command)
    if (!callbacks?.length) return false
    return dispatchToCallbacks(callbacks, request.param, sender, response)
  },

  /**
   * Registers a callback for the command.
   * The same command can be registered from several places; each registration
   * is removed by calling the function it returns.
   * @returns A function that removes this registration.
   */
  addListener<M = any>(
    command: IpcCommand,
    callback: IpcCallback<M>,
  ): IpcUnsubscribe {
    // One onMessage listener serves every registration, so messages from
    // tabs, ports and the service worker itself share dispatchToCallbacks.
    if (!onMessageRegistered) {
      chrome.runtime.onMessage.addListener(Ipc.handleMessage)
      onMessageRegistered = true
    }
    // A function unique to this registration, so unsubscribing removes this
    // entry even when the same callback is registered more than once.
    const entry: IpcCallback = (param, sender, response) =>
      callback(param as M, sender, response)
    ;(Ipc.listeners[command] ??= []).push(entry)

    let removed = false
    return () => {
      if (removed) return
      removed = true
      const callbacks = Ipc.listeners[command]
      const index = callbacks?.indexOf(entry) ?? -1
      if (index < 0) return
      callbacks.splice(index, 1)
      if (callbacks.length === 0) delete Ipc.listeners[command]
    }
  },

  async getTabId() {
    return Ipc.send(ServiceWorkerCommand.getTabId)
  },

  async getActiveTabId() {
    return Ipc.send(ServiceWorkerCommand.getActiveTabId)
  },

  /** Returns the browser zoom factor of the sender's tab (1 = 100%). */
  async getZoom(): Promise<number> {
    return Ipc.send(ServiceWorkerCommand.getZoom)
  },

  async sendQueue(tabId: number, command: IpcCommand, param?: unknown) {
    const queue = await Storage.get<Message[]>(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
    )
    queue.push({ tabId, command, param })
    return Storage.set(SESSION_STORAGE_KEY.MESSAGE_QUEUE, queue)
  },

  async recvQueue(tabId: number, command: IpcCommand): Promise<Message | null> {
    const queue = await Storage.get<Message[]>(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
    )

    const messages = queue.filter(
      (m) => m.tabId === tabId && command === m.command,
    )

    // Get only the first message.
    const message = messages[0]
    if (message) {
      // Remove consumed message from the queue.
      await Storage.set(
        SESSION_STORAGE_KEY.MESSAGE_QUEUE,
        queue.filter((m) => m !== message),
      )
    }
    return message
  },

  async isQueueEmpty(tabId: number, command: IpcCommand): Promise<boolean> {
    const queue = await Storage.get<Message[]>(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
    )
    return !queue.some(
      (message) => message.tabId === tabId && message.command === command,
    )
  },

  async removeQueue(tabId: number, command: IpcCommand) {
    const queue = await Storage.get<Message[]>(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
    )
    await Storage.set(
      SESSION_STORAGE_KEY.MESSAGE_QUEUE,
      queue.filter((m) => !(m.tabId === tabId && m.command === command)),
    )
  },

  msgQueueChangedlisteners: {} as Record<
    number,
    Record<IpcCommand, MessageQueueCallback>
  >,

  addQueueChangedListener(
    tabId: number,
    command: IpcCommand,
    callback: MessageQueueCallback,
  ) {
    if (!Ipc.msgQueueChangedlisteners[tabId]) {
      Ipc.msgQueueChangedlisteners[tabId] = {} as Record<
        IpcCommand,
        MessageQueueCallback
      >
    }
    Ipc.msgQueueChangedlisteners[tabId][command] = callback
  },

  removeQueueChangedLisner(tabId: number, command: IpcCommand) {
    delete Ipc.msgQueueChangedlisteners[tabId][command]
  },
}

Ipc.init()
