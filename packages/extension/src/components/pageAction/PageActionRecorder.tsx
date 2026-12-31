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

import { buildFilePasteParam, type PageAction } from "@/services/pageAction"
import { PAGE_ACTION_EVENT } from "@/const"
import { Storage, SESSION_STORAGE_KEY as STORAGE_KEY } from "@/services/storage"
import { Ipc, ServiceWorkerCommand, TabCommand } from "@/services/ipc"
import type {
  PageActionRecorderOption,
  PageActionRecordingData,
  PageActionStep,
  PopupOption,
  Point,
  DeepPartial,
  UserVariable,
} from "@/types"
import { isEmpty, capitalize, cn } from "@/lib/utils"

import zc from "@/components/zoomCompensation.module.css"
import css from "./PageActionRecorder.module.css"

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
              onChange={handleOnChangeStep}
              isRecordEnabled={!(editorOpen || removeOpen)}
              ref={setControllerElm}
            />
          </Draggable>
          <div className={cn("contents", css.zoomScope)} style={zoomStyle}>
            {!editorOpen && <InputPopup userVariables={userVariables} />}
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
