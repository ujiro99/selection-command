import { useEffect, useState } from "react"
import type { CSSProperties } from "react"
import { restrictToParentElement } from "@dnd-kit/modifiers"
import { DndContext, DragEndEvent } from "@dnd-kit/core"

import { usePageActionContext } from "@/hooks/pageAction/usePageActionContext"
import { usePageZoom, zoomCompensationContext } from "@/hooks/usePageZoom"
import { InputPopup } from "@/components/pageAction/InputPopup"
import { InputEditor } from "@/components/pageAction/InputEditor"
import { RemoveDialog } from "@/components/option/RemoveDialog"
import { TypeIcon } from "@/components/pageAction/TypeIcon"
import { Controller } from "@/components/pageAction/Controller"
import { Draggable } from "@/components/pageAction/Draggable"
import type { StepDraft } from "@/components/pageAction/PageActionItem"

import {
  buildFilePasteParam,
  createFilePasteParam,
  decodeImageDataUrl,
  INSERT,
  tryAttachFileNow,
  type PageAction,
} from "@/services/pageAction"
import { PAGE_ACTION_EVENT, SelectorType } from "@/const"
import { queryElement } from "@/services/pageAction/queryElement"
import { generateSelector } from "@/lib/generateSelector"
import { isTextNode } from "@/services/dom"
import { Storage, SESSION_STORAGE_KEY as STORAGE_KEY } from "@/services/storage"
import { Ipc, ServiceWorkerCommand, TabCommand } from "@/services/ipc"
import { t } from "@/services/i18n"
import type {
  PageActionRecorderOption,
  PageActionRecordingData,
  PageActionStep,
  PopupOption,
  Point,
  DeepPartial,
  UserVariable,
  RecordedPageActionStep,
} from "@/types"
import {
  isEmpty,
  capitalize,
  cn,
  isPopup,
  generateRandomID,
  truncate,
} from "@/lib/utils"

import zc from "@/components/zoomCompensation.module.css"
import css from "./PageActionRecorder.module.css"

const FALLBACK_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

async function createSamplePngFile(): Promise<File> {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas")
    canvas.width = 128
    canvas.height = 128
    const ctx = canvas.getContext?.("2d")
    if (ctx && typeof canvas.toBlob === "function") {
      const grad = ctx.createLinearGradient(0, 0, 128, 128)
      grad.addColorStop(0, "#2563eb")
      grad.addColorStop(1, "#0ea5e9")
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 128, 128)
      ctx.fillStyle = "#ffffff"
      ctx.font = "bold 16px sans-serif"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText("SAMPLE", 64, 64)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      )
      if (blob) {
        return new File([blob], "sample-capture.png", { type: "image/png" })
      }
    }
  }
  const bytes = decodeImageDataUrl(FALLBACK_PNG_DATA_URL)
  return new File([bytes], "sample-capture.png", { type: "image/png" })
}

async function createSampleFile(
  source: INSERT.CAPTURED_IMAGE | INSERT.PAGE_HTML | INSERT.SELECTION_HTML,
): Promise<File> {
  if (source === INSERT.PAGE_HTML) {
    return new File(
      [
        "<!doctype html><html><head><title>Sample Page</title></head><body><p>Sample page HTML for recording</p></body></html>",
      ],
      "sample-page.html",
      { type: "text/html" },
    )
  }
  if (source === INSERT.SELECTION_HTML) {
    return new File(
      ["<div>Sample selection HTML for recording</div>"],
      "sample-selection.html",
      { type: "text/html" },
    )
  }
  return createSamplePngFile()
}

export function PageActionRecorder(): JSX.Element {
  const { isRecording } = usePageActionContext()
  // The controller and the input menu always cancel the browser zoom,
  // regardless of the followBrowserZoom setting of the selection menu.
  const zoomCompensation = 1 / usePageZoom(isRecording === true)
  const zoomStyle = {
    "--sc-zoom-compensation": zoomCompensation,
  } as CSSProperties
  const [steps, setSteps] = useState<PageActionStep[]>([])
  const [userVariables, setUserVariables] = useState<UserVariable[]>([])
  // The viewport size in CSS px, the same unit as the controller position.
  // It also changes with the browser zoom.
  const [viewportSize, setViewportSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  })
  const [position, setPosition] = useState<Point | undefined>()
  const [controllerElm, setControllerElm] = useState<HTMLDivElement | null>()

  // for Direct Attach File picker (non-text targets & document paste)
  type FileAttachSource =
    | INSERT.CAPTURED_IMAGE
    | INSERT.PAGE_HTML
    | INSERT.SELECTION_HTML
  const [attachState, setAttachState] = useState<
    | { mode: "picking" }
    | { mode: "choosing"; selector: string; label: string }
    | null
  >(null)
  const [hoveredRect, setHoveredRect] = useState<DOMRect | null>(null)
  const [testSampleImage, setTestSampleImage] = useState(true)
  const [sampleStatus, setSampleStatus] = useState<{
    ok: boolean
    text: string
  } | null>(null)

  useEffect(() => {
    if (!sampleStatus) return
    const timer = setTimeout(() => setSampleStatus(null), 6000)
    return () => clearTimeout(timer)
  }, [sampleStatus])

  const injectSampleFileIfRequested = async (
    selector: string,
    source: FileAttachSource,
    targetElmOverride?: HTMLElement | null,
  ) => {
    const elm =
      targetElmOverride ??
      (selector === "body"
        ? document.body
        : queryElement(selector, SelectorType.css))
    const kind = source === INSERT.CAPTURED_IMAGE ? "PNG" : "HTML"
    if (!elm) {
      setSampleStatus({
        ok: false,
        text: `Target element not found for sample ${kind}.`,
      })
      return
    }
    try {
      const file = await createSampleFile(source)
      const method = tryAttachFileNow(elm, file)
      if (method) {
        const methodLabel =
          method === "fileInput" ? "file input" : method
        setSampleStatus({
          ok: true,
          text: `Sample ${kind} accepted (${methodLabel}). Recording-only test — live runs send real content.`,
        })
      } else {
        setSampleStatus({
          ok: false,
          text: `Sample ${kind} not accepted — try another target or Current page (body).`,
        })
      }
    } catch (err) {
      console.warn(`[PageActionRecorder] Sample ${kind} test failed:`, err)
      setSampleStatus({
        ok: false,
        text: `Sample ${kind} test failed — try another target or Current page (body).`,
      })
    }
  }

  const addFilePasteStep = (
    selector: string,
    source: FileAttachSource,
    label: string,
  ) => {
    const param = createFilePasteParam(selector, source, label)
    const step: PageActionStep = {
      id: generateRandomID(),
      delayMs: 0,
      skipRenderWait: false,
      param,
    }
    Ipc.send<RecordedPageActionStep>(ServiceWorkerCommand.addPageAction, step)
  }

  const handlePopupFileAttach = (
    source: FileAttachSource,
    targetElm: HTMLElement | Text,
  ) => {
    const elm = isTextNode(targetElm) ? targetElm.parentElement : targetElm
    if (!elm) return
    const selector = generateSelector(elm)
    if (isEmpty(selector)) return
    const rawLabel =
      (elm as HTMLInputElement).placeholder ||
      elm.ariaLabel ||
      elm.getAttribute("name") ||
      elm.innerText ||
      "File paste"
    addFilePasteStep(selector, source, truncate(rawLabel))
    if (testSampleImage && elm instanceof HTMLElement) {
      void injectSampleFileIfRequested(selector, source, elm)
    }
  }

  useEffect(() => {
    if (attachState?.mode !== "picking") {
      setHoveredRect(null)
      return
    }
    const isIgnored = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return true
      return isPopup(target) || target.closest("[data-sc-attach-ui]") != null
    }
    const blockEvent = (e: Event) => {
      if (isIgnored(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || isIgnored(e.target)) {
        setHoveredRect(null)
        return
      }
      setHoveredRect(e.target.getBoundingClientRect())
    }
    const onClickPick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || isIgnored(e.target)) return
      const target = e.target
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      const selector = generateSelector(target)
      if (isEmpty(selector)) return
      const label = truncate(
        (target as HTMLInputElement).placeholder ||
          target.ariaLabel ||
          (target as HTMLInputElement).name ||
          (target as HTMLElement).innerText ||
          target.tagName.toLowerCase(),
      )
      setAttachState({ mode: "choosing", selector, label })
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        setAttachState(null)
      }
    }
    window.addEventListener("mousemove", onMouseMove, true)
    window.addEventListener("pointerdown", blockEvent, true)
    window.addEventListener("mousedown", blockEvent, true)
    window.addEventListener("click", onClickPick, true)
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      window.removeEventListener("mousemove", onMouseMove, true)
      window.removeEventListener("pointerdown", blockEvent, true)
      window.removeEventListener("mousedown", blockEvent, true)
      window.removeEventListener("click", onClickPick, true)
      window.removeEventListener("keydown", onKeyDown, true)
      setHoveredRect(null)
    }
  }, [attachState?.mode])

  useEffect(() => {
    if (attachState?.mode !== "choosing") return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        setAttachState(null)
      }
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [attachState?.mode])

  // for Editor
  const [editorState, setEditorState] = useState<{
    id: string
    mode: "edit" | "convert"
    draft?: StepDraft
  } | null>(null)
  const editStep = editorState
    ? steps.find((a) => a.id === editorState.id)
    : undefined
  const isConvertMode = editorState?.mode === "convert"
  const editorValue = isConvertMode
    ? ""
    : ((editStep?.param as PageAction.Input | PageAction.FilePaste)?.value ??
      "")
  const editorOpen = editorState != null
  const showFilePaste =
    isConvertMode || editStep?.param.type === PAGE_ACTION_EVENT.filePaste

  // for RemoveDialog
  const [removeId, setRemoveId] = useState<string | null>(null)
  const removeStep = steps.find((a) => a.id === removeId)
  const removeOpen = !isEmpty(removeId)
  const hasLabel = !isEmpty(removeStep?.param.label)

  const editInputAction = (value: string) => {
    if (!editorState || !editStep) return
    if (editorState.mode === "convert") {
      const nextParam = buildFilePasteParam(
        editStep.param,
        value,
        editorState.draft?.label,
      )
      if (nextParam) {
        Ipc.send(ServiceWorkerCommand.updatePageAction, {
          id: editorState.id,
          partial: {
            delayMs: editorState.draft?.delayMs ?? editStep.delayMs,
            param: nextParam,
          },
        })
      }
    } else {
      Ipc.send(ServiceWorkerCommand.updatePageAction, {
        id: editorState.id,
        partial: { param: { value } },
      })
    }
    setEditorState(null)
  }

  const handleOnChangeStep = (
    id: string,
    partial: DeepPartial<PageActionStep>,
  ) => {
    Ipc.send(ServiceWorkerCommand.updatePageAction, { id, partial })
  }

  const removeAction = (id: string | null) => {
    if (id == null) return
    Ipc.send(ServiceWorkerCommand.removePageAction, { id })
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    if (event.active.rect.current.translated == null) return
    const newPos = {
      x: event.active.rect.current.translated?.left,
      y: event.active.rect.current.translated?.top,
    }
    setPosition(newPos)
    Storage.get<PageActionRecorderOption>(STORAGE_KEY.PA_RECORDER_OPTION).then(
      (data) => {
        Storage.set(STORAGE_KEY.PA_RECORDER_OPTION, {
          ...data,
          controllerPosition: newPos,
        })
      },
    )
  }

  useEffect(() => {
    const update = (data: PageActionRecordingData) => {
      data?.steps && setSteps(data.steps ?? [])
      setUserVariables(data?.userVariables ?? [])
    }
    const update2 = (opt: PageActionRecorderOption) => {
      opt?.controllerPosition && setPosition(opt.controllerPosition)
    }
    Storage.get<PageActionRecordingData>(STORAGE_KEY.PA_RECORDING).then(update)
    Storage.get<PageActionRecorderOption>(STORAGE_KEY.PA_RECORDER_OPTION).then(
      update2,
    )
    Storage.addListener<PageActionRecordingData>(
      STORAGE_KEY.PA_RECORDING,
      update,
    )
    Storage.addListener<PageActionRecorderOption>(
      STORAGE_KEY.PA_RECORDER_OPTION,
      update2,
    )
    return () => {
      Storage.removeListener(STORAGE_KEY.PA_RECORDING, update)
      Storage.removeListener(STORAGE_KEY.PA_RECORDER_OPTION, update2)
    }
  }, [])

  useEffect(() => {
    const listener = (param: any, _sender: any, _response: any) => {
      const update = async () => {
        const data = await Storage.get<PageActionRecordingData>(
          STORAGE_KEY.PA_RECORDING,
        )
        data.size = param as PopupOption
        await Storage.set<PageActionRecordingData>(
          STORAGE_KEY.PA_RECORDING,
          data,
        )
      }
      update()
      return false
    }
    return Ipc.addListener(TabCommand.sendWindowSize, listener)
  }, [])

  useEffect(() => {
    const handleResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight })
    }
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  // Reset the controller to the initial position when it overflows the
  // viewport. The zoom compensation is a dependency because the size of the
  // controller in CSS px follows it, and it may be updated after the resize.
  useEffect(() => {
    if (controllerElm && position) {
      const rect = controllerElm.getBoundingClientRect()
      const over =
        viewportSize.width < position.x + rect.width ||
        viewportSize.height < position.y + rect.height
      if (over) {
        setPosition(undefined)
      }
    }
  }, [controllerElm, position, viewportSize, zoomCompensation])

  if (!isRecording) return <></>

  return (
    <DndContext onDragEnd={handleDragEnd} modifiers={[restrictToParentElement]}>
      <div className="fixed inset-0 pointer-events-none z-2147483647">
        <zoomCompensationContext.Provider value={zoomCompensation}>
          {/* dnd-kit measures the parent of the draggable node, so the scope
              is set on the draggable itself rather than on a wrapper. */}
          <Draggable
            id="controller"
            position={position}
            className={cn("z-10", css.zoomScope)}
            style={zoomStyle}
          >
            <Controller
              steps={steps}
              onClickRemove={setRemoveId}
              onClickEdit={(id) => setEditorState({ id, mode: "edit" })}
              onConvertToFilePaste={(id, draft) =>
                setEditorState({ id, mode: "convert", draft })
              }
              onClickAttachFile={() => setAttachState({ mode: "picking" })}
              onChange={handleOnChangeStep}
              isRecordEnabled={!(editorOpen || removeOpen || attachState != null)}
              ref={setControllerElm}
            />
          </Draggable>
          {sampleStatus && (
            <div
              className={cn(
                "fixed top-3 left-1/2 -translate-x-1/2 pointer-events-auto z-30 flex items-center gap-2 px-3 py-2 text-xs border",
                sampleStatus.ok
                  ? "bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/95 dark:text-emerald-100 dark:border-emerald-700"
                  : "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/95 dark:text-amber-100 dark:border-amber-700",
                css.zoomScope,
                zc.rounded,
                zc.shadowLg,
              )}
              style={zoomStyle}
              data-sc-attach-ui="true"
              data-testid="page-action-sample-status"
            >
              <span>{sampleStatus.text}</span>
              <button
                type="button"
                className="underline font-medium"
                onClick={() => setSampleStatus(null)}
              >
                Dismiss
              </button>
            </div>
          )}
          {attachState?.mode === "picking" && hoveredRect && (
            <div
              className="fixed border-2 border-dashed border-sky-500 bg-sky-500/10 pointer-events-none z-20"
              style={{
                left: hoveredRect.left,
                top: hoveredRect.top,
                width: hoveredRect.width,
                height: hoveredRect.height,
              }}
            />
          )}
          {attachState?.mode === "picking" && (
            <div
              className={cn(
                "fixed top-3 left-1/2 -translate-x-1/2 pointer-events-auto z-30 flex items-center gap-2 bg-white/95 dark:bg-gray-900/95 px-3 py-2 text-xs text-gray-800 dark:text-gray-100 border",
                css.zoomScope,
                zc.rounded,
                zc.border,
                zc.shadowLg,
              )}
              style={zoomStyle}
              data-sc-attach-ui="true"
              data-testid="page-action-attach-picker"
            >
              <span>Click an upload target element</span>
              <button
                type="button"
                className={cn(
                  "px-2 py-1 bg-sky-600 text-white hover:bg-sky-700 font-medium",
                  zc.roundedSm,
                )}
                onClick={() =>
                  setAttachState({
                    mode: "choosing",
                    selector: "body",
                    label: "Current page",
                  })
                }
                data-testid="page-action-attach-current-page"
              >
                Current page (body)
              </button>
              <button
                type="button"
                className={cn(
                  "px-2 py-1 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800",
                  zc.roundedSm,
                )}
                onClick={() => setAttachState(null)}
              >
                {t("PageAction_InputEditor_cancel")}
              </button>
            </div>
          )}
          {attachState?.mode === "choosing" && (
            <div
              className={cn(
                "fixed top-3 left-1/2 -translate-x-1/2 pointer-events-auto z-30 flex flex-col gap-2 bg-white/95 dark:bg-gray-900/95 p-3 text-xs text-gray-800 dark:text-gray-100 border min-w-64",
                css.zoomScope,
                zc.rounded,
                zc.border,
                zc.shadowLg,
              )}
              style={zoomStyle}
              data-sc-attach-ui="true"
              data-testid="page-action-attach-chooser"
            >
              <div className="font-medium">
                {t("PageAction_InputMenu_fileAttach")}:{" "}
                <code
                  className={cn(
                    "font-mono text-[11px] bg-gray-100 dark:bg-gray-800 px-1 py-0.5",
                    zc.roundedSm,
                  )}
                >
                  {attachState.selector}
                </code>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={testSampleImage}
                  onChange={(e) => setTestSampleImage(e.target.checked)}
                  data-testid="page-action-test-sample-toggle"
                />
                <span>Test with sample file now (recording only)</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    [INSERT.CAPTURED_IMAGE, "PageAction_InputMenu_capturedImage"],
                    [INSERT.PAGE_HTML, "PageAction_InputMenu_pageHtml"],
                    [
                      INSERT.SELECTION_HTML,
                      "PageAction_InputMenu_selectionHtml",
                    ],
                  ] as const
                ).map(([source, key]) => (
                  <button
                    key={source}
                    type="button"
                    className={cn(
                      "px-2.5 py-1 bg-sky-600 text-white hover:bg-sky-700 font-medium",
                      zc.roundedSm,
                    )}
                    data-testid={`page-action-attach-source-${source}`}
                    onClick={async () => {
                      addFilePasteStep(
                        attachState.selector,
                        source,
                        attachState.label,
                      )
                      if (testSampleImage) {
                        await injectSampleFileIfRequested(
                          attachState.selector,
                          source,
                        )
                      }
                      setAttachState(null)
                    }}
                  >
                    {t(key)}
                  </button>
                ))}
                <button
                  type="button"
                  className={cn(
                    "px-2 py-1 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800",
                    zc.roundedSm,
                  )}
                  onClick={() => setAttachState(null)}
                >
                  {t("PageAction_InputEditor_cancel")}
                </button>
              </div>
            </div>
          )}
          <div className={cn("contents", css.zoomScope)} style={zoomStyle}>
            {!editorOpen && attachState == null && (
              <InputPopup
                userVariables={userVariables}
                onSelectFileAttach={handlePopupFileAttach}
              />
            )}
            <InputEditor
              key={
                editorState
                  ? `${editorState.mode}-${editorState.id}`
                  : "closed"
              }
              open={editorOpen}
              onOpenChange={(o) => !o && setEditorState(null)}
              value={editorValue}
              onSubmit={editInputAction}
              userVariables={userVariables}
              showFilePaste={showFilePaste}
              requireNonEmpty={isConvertMode}
            />
            <RemoveDialog
              open={removeOpen}
              onOpenChange={(o) => !o && setRemoveId(null)}
              onRemove={() => removeAction(removeId)}
              className={cn(zc.border, zc.shadowLg)}
              // Pin the sm layout: breakpoints follow the viewport width in
              // CSS px, which changes with the browser zoom.
              footerClassName="flex-row justify-end space-x-2"
            >
              {removeStep && (
                <div>
                  <p className="text-base font-medium font-mono flex items-center gap-1.5">
                    <TypeIcon
                      type={removeStep.param.type}
                      className="size-5 stroke-gray-700 dark:stroke-gray-300"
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
          </div>
        </zoomCompensationContext.Provider>
      </div>
    </DndContext>
  )
}
