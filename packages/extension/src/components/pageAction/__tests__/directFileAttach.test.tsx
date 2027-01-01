import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import {
  INSERT,
  createFilePasteParam,
  isPasteKeyboardParam,
  tryAttachFileNow,
} from "@/services/pageAction"
import { PAGE_ACTION_EVENT, SelectorType } from "@/const"
import { InputMenu, InputPopup } from "../InputPopup"
import { PageActionRecorder } from "../PageActionRecorder"
import { usePageActionContext } from "@/hooks/pageAction/usePageActionContext"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"

vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
}))

vi.mock("@/hooks/pageAction/usePageActionContext", () => ({
  usePageActionContext: vi.fn(),
}))

vi.mock("@/hooks/usePageZoom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/usePageZoom")>()),
  usePageZoom: () => 1,
}))

vi.mock("@/hooks/themeContext", () => ({
  useThemeContext: () => "light",
}))

vi.mock("@/services/pageAction", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/pageAction")>()),
  PageActionListener: { start: vi.fn(), stop: vi.fn(), setSteps: vi.fn() },
}))

vi.mock("@/services/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/storage")>()
  return {
    ...actual,
    Storage: {
      ...actual.Storage,
      get: vi.fn().mockResolvedValue({ steps: [], userVariables: [] }),
      set: vi.fn().mockResolvedValue(true),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  }
})

vi.mock("@/services/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/ipc")>()
  return {
    ...actual,
    Ipc: {
      ...actual.Ipc,
      send: vi.fn(),
      addListener: vi.fn(() => () => {}),
    },
  }
})

describe("Track D — direct filePaste recording", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(usePageActionContext).mockReturnValue({
      isRecording: true,
      isRunning: false,
      status: undefined,
    } as unknown as ReturnType<typeof usePageActionContext>)
  })

  it("identifies Ctrl+V and Cmd+V keyboard params and creates typed filePaste params", () => {
    expect(
      isPasteKeyboardParam({
        type: PAGE_ACTION_EVENT.keyboard,
        label: "Ctrl+v",
        key: "v",
        code: "KeyV",
        keyCode: 86,
        shiftKey: false,
        ctrlKey: true,
        altKey: false,
        metaKey: false,
        targetSelector: "body",
        selectorType: SelectorType.css,
      }),
    ).toBe(true)
    expect(
      isPasteKeyboardParam({
        type: PAGE_ACTION_EVENT.keyboard,
        label: "Ctrl+c",
        key: "c",
        code: "KeyC",
        keyCode: 67,
        shiftKey: false,
        ctrlKey: true,
        altKey: false,
        metaKey: false,
        targetSelector: "body",
        selectorType: SelectorType.css,
      }),
    ).toBe(false)

    expect(
      createFilePasteParam("#drop", INSERT.CAPTURED_IMAGE, "Drop zone"),
    ).toEqual({
      type: PAGE_ACTION_EVENT.filePaste,
      label: "Drop zone",
      selector: "#drop",
      selectorType: SelectorType.css,
      value: "{{CapturedImage}}",
      fileName: "capture.png",
      fileType: "image/png",
    })
    expect(
      createFilePasteParam("body", INSERT.PAGE_HTML, "Current page"),
    ).toMatchObject({
      value: "{{PageHtml}}",
      fileName: "page.html",
      fileType: "text/html",
    })
  })

  it("routes Attach File clicks to onSelectFileAttach instead of inserting text", async () => {
    const textarea = document.createElement("textarea")
    textarea.value = "keep me"
    const onSelectFileAttach = vi.fn()

    render(
      <InputMenu
        targetElm={textarea}
        hideFilePaste={false}
        onSelectFileAttach={onSelectFileAttach}
      />,
    )

    fireEvent.mouseEnter(screen.getByText("PageAction_InputMenu_fileAttach"))
    fireEvent.click(
      await screen.findByText("PageAction_InputMenu_capturedImage"),
    )

    expect(onSelectFileAttach).toHaveBeenCalledWith(INSERT.CAPTURED_IMAGE)
    expect(textarea.value).toBe("keep me")
  })

  it("closes InputPopup immediately after selecting an Attach File item and preserves targetElm", async () => {
    const textarea = document.createElement("textarea")
    textarea.id = "composer"
    document.body.appendChild(textarea)
    const onSelectFileAttach = vi.fn()

    try {
      render(<InputPopup onSelectFileAttach={onSelectFileAttach} />)
      fireEvent.focusIn(textarea)

      const attachMenu = await screen.findByText(
        "PageAction_InputMenu_fileAttach",
      )
      fireEvent.mouseEnter(attachMenu)
      fireEvent.click(
        await screen.findByText("PageAction_InputMenu_capturedImage"),
      )

      expect(onSelectFileAttach).toHaveBeenCalledTimes(1)
      expect(onSelectFileAttach).toHaveBeenCalledWith(
        INSERT.CAPTURED_IMAGE,
        textarea,
      )
      await waitFor(() =>
        expect(
          screen.queryByText("PageAction_InputMenu_fileAttach"),
        ).not.toBeInTheDocument(),
      )
    } finally {
      textarea.remove()
    }
  })

  it("picks an upload target without activating its click handler and creates a filePaste step directly", async () => {
    const target = document.createElement("button")
    target.id = "upload-zone"
    target.textContent = "Upload Zone"
    const realClick = vi.fn()
    target.addEventListener("click", realClick)
    document.body.appendChild(target)

    try {
      render(<PageActionRecorder />)
      fireEvent.click(
        await screen.findByTestId("page-action-attach-file-button"),
      )
      expect(
        screen.getByTestId("page-action-attach-picker"),
      ).toBeInTheDocument()

      fireEvent.click(target)
      expect(realClick).not.toHaveBeenCalled()

      expect(
        await screen.findByTestId("page-action-attach-chooser"),
      ).toBeInTheDocument()
      fireEvent.click(
        screen.getByTestId(
          `page-action-attach-source-${INSERT.CAPTURED_IMAGE}`,
        ),
      )

      await waitFor(() =>
        expect(Ipc.send).toHaveBeenCalledWith(
          ServiceWorkerCommand.addPageAction,
          expect.objectContaining({
            param: expect.objectContaining({
              type: PAGE_ACTION_EVENT.filePaste,
              selector: "#upload-zone",
              value: "{{CapturedImage}}",
              fileName: "capture.png",
              fileType: "image/png",
            }),
          }),
        ),
      )
    } finally {
      target.remove()
    }
  })

  it("supports explicit Current page (body) target and Escape cancellation", async () => {
    render(<PageActionRecorder />)

    fireEvent.click(await screen.findByTestId("page-action-attach-file-button"))
    fireEvent.click(screen.getByTestId("page-action-attach-current-page"))
    expect(
      await screen.findByTestId("page-action-attach-chooser"),
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByTestId(`page-action-attach-source-${INSERT.PAGE_HTML}`),
    )

    await waitFor(() =>
      expect(Ipc.send).toHaveBeenCalledWith(
        ServiceWorkerCommand.addPageAction,
        expect.objectContaining({
          param: expect.objectContaining({
            type: PAGE_ACTION_EVENT.filePaste,
            selector: "body",
            value: "{{PageHtml}}",
          }),
        }),
      ),
    )

    vi.mocked(Ipc.send).mockClear()
    fireEvent.click(screen.getByTestId("page-action-attach-file-button"))
    expect(screen.getByTestId("page-action-attach-picker")).toBeInTheDocument()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.queryByTestId("page-action-attach-picker"),
    ).not.toBeInTheDocument()
    expect(Ipc.send).not.toHaveBeenCalled()
  })

  it("tests sample PNG attachment via paste/fileInput/drop and reports status in recorder", async () => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], "s.png", {
      type: "image/png",
    })
    const wrapper = document.createElement("div")
    const target = document.createElement("div")
    target.id = "sample-drop"
    const fileInput = document.createElement("input")
    fileInput.type = "file"
    fileInput.accept = "image/*"
    let attachedFiles: File[] = []
    Object.defineProperty(fileInput, "files", {
      configurable: true,
      get: () => attachedFiles,
      set: (v) => {
        attachedFiles = Array.from(v)
      },
    })
    wrapper.appendChild(target)
    wrapper.appendChild(fileInput)
    document.body.appendChild(wrapper)

    try {
      // Paste rejected, falls back to adjacent fileInput
      expect(tryAttachFileNow(target, file)).toBe("fileInput")
      expect(attachedFiles).toHaveLength(1)

      // When target handles paste (preventDefault), returns "paste"
      const pasteHandler = vi.fn((e: Event) => e.preventDefault())
      target.addEventListener("paste", pasteHandler)
      expect(tryAttachFileNow(target, file)).toBe("paste")
      expect(pasteHandler).toHaveBeenCalledTimes(1)

      // Full recorder UI flow with default-on sample PNG test
      render(<PageActionRecorder />)
      fireEvent.click(
        await screen.findByTestId("page-action-attach-file-button"),
      )
      fireEvent.click(target)
      expect(
        await screen.findByTestId("page-action-test-sample-toggle"),
      ).toBeChecked()
      fireEvent.click(
        screen.getByTestId(
          `page-action-attach-source-${INSERT.CAPTURED_IMAGE}`,
        ),
      )

      await waitFor(() =>
        expect(
          screen.getByTestId("page-action-sample-status"),
        ).toHaveTextContent("Sample PNG accepted (paste)"),
      )
    } finally {
      wrapper.remove()
    }
  })
})
