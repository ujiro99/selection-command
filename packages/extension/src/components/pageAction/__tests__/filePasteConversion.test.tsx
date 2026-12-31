import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { useForm, FormProvider } from "react-hook-form"
import {
  PAGE_ACTION_EVENT,
  PAGE_ACTION_OPEN_MODE,
  SelectorType,
  OPEN_MODE,
} from "@/const"
import {
  buildFilePasteParam,
  getFilePasteTargetSelector,
  type PageAction,
} from "@/services/pageAction"
import { update as updateRecordedStep } from "@/services/pageAction/serviceWorker"
import { Storage, SESSION_STORAGE_KEY } from "@/services/storage"
import { TypeIcon } from "@/components/pageAction/TypeIcon"
import { PageActionSection } from "@/components/option/editor/PageActionSection"
import { commandSchema } from "@/types/schema"
import type { PageActionStep } from "@/types"

const LOCALE_MAP = vi.hoisted(
  (): Record<string, string> => ({
    PageAction_InputMenu_mark_selectedText: "SelectedText",
    PageAction_InputMenu_mark_url: "Url",
    PageAction_InputMenu_mark_clipboard: "Clipboard",
    PageAction_InputMenu_mark_lang: "Lang",
    PageAction_InputMenu_mark_pageHtml: "PageHtml",
    PageAction_InputMenu_mark_selectionHtml: "SelectionHtml",
    PageAction_InputMenu_mark_capturedImage: "CapturedImage",
    PageAction_InputMenu_fileAttach: "File Attach",
    PageAction_InputMenu_capturedImage: "CapturedImage",
    PageAction_InputMenu_pageHtml: "PageHtml",
    PageAction_InputMenu_selectionHtml: "SelectionHtml",
    PageAction_InputMenu_insertText: "Insert",
    PageAction_InputEditor_title: "Edit input",
    PageAction_InputEditor_description: "Edit step value",
    PageAction_InputEditor_placeholder: "Value...",
    PageAction_InputEditor_cancel: "Cancel",
    PageAction_InputEditor_save: "Save",
    PageAction_Item_convertToFilePaste: "Convert to File Paste",
    Option_pageAction_requiresRegionCapture: "Requires region capture",
    Option_pageAction_label: "Label",
    Option_pageAction_value: "Value",
    Option_pageAction_delay: "Delay",
    Option_pageAction_title: "Page Action",
    Option_pageAction_desc: "Description",
    Option_startUrl: "Start URL",
    Option_startUrl_desc: "Start URL desc",
    Option_pageAction_openMode: "Open Mode",
    Option_displayMode_desc: "Display Mode desc",
    Option_userVariables: "User Variables",
    Option_userVariables_desc: "User Variables desc",
    Option_urlPlaceholders_tooltip: "Placeholders",
    Option_remove_tooltip: "Remove",
  }),
)

vi.mock("@/services/i18n", () => ({
  t: (key: string) => LOCALE_MAP[key] ?? key,
}))

vi.mock("@/hooks/option/useAiServiceForUrl", () => ({
  useAiServiceForUrl: () => undefined,
}))

vi.mock("@/components/option/field/UserVariablesField", () => ({
  UserVariablesField: () => null,
}))

vi.mock("@/components/option/field/OpenModeToggleField", () => ({
  OpenModeToggleField: () => null,
}))

vi.mock("@/hooks/themeContext", () => ({
  useThemeContext: () => "light",
}))

vi.mock("@/services/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/storage")>()
  return {
    ...actual,
    Storage: {
      ...actual.Storage,
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue(true),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      update: vi.fn().mockResolvedValue(true),
      addCommandListener: vi.fn(),
    },
  }
})

const keyboardStep = (overrides?: Partial<PageActionStep>): PageActionStep => ({
  id: "step-kbd",
  delayMs: 250,
  skipRenderWait: true,
  param: {
    type: PAGE_ACTION_EVENT.keyboard,
    label: "Ctrl+v",
    key: "v",
    code: "KeyV",
    keyCode: 86,
    shiftKey: false,
    ctrlKey: true,
    altKey: false,
    metaKey: false,
    targetSelector: "#upload-target",
    selectorType: SelectorType.css,
  },
  ...overrides,
})

const clickStep: PageActionStep = {
  id: "step-click",
  delayMs: 100,
  skipRenderWait: false,
  param: {
    type: PAGE_ACTION_EVENT.click,
    label: "Upload area",
    selector: ".dropzone",
    selectorType: SelectorType.css,
  },
}

const inputStep: PageActionStep = {
  id: "step-input",
  delayMs: 50,
  skipRenderWait: false,
  param: {
    type: PAGE_ACTION_EVENT.input,
    label: "Prompt",
    selector: "textarea[name='q']",
    selectorType: SelectorType.css,
    value: "hello",
  },
}

const scrollStep: PageActionStep = {
  id: "step-scroll",
  delayMs: 0,
  skipRenderWait: false,
  param: {
    type: PAGE_ACTION_EVENT.scroll,
    label: "x: 0, y: 200",
    x: 0,
    y: 200,
  },
}

function EditorHarness({
  initialSteps,
  onCaptureForm,
}: {
  initialSteps: PageActionStep[]
  onCaptureForm?: (getSteps: () => PageActionStep[]) => void
}) {
  const form = useForm({
    defaultValues: {
      iconUrl: "https://example.com/icon.png",
      pageActionOption: {
        startUrl: "https://example.com/upload",
        pageUrl: "",
        openMode: PAGE_ACTION_OPEN_MODE.TAB,
        steps: initialSteps,
        userVariables: [],
      },
    },
  })
  onCaptureForm?.(() => form.getValues("pageActionOption.steps"))
  return (
    <FormProvider {...form}>
      <PageActionSection form={form} openRecorder={() => {}} />
    </FormProvider>
  )
}

async function openStepPopoverForEdit(testId: string) {
  const item = screen.getByTestId(testId)
  fireEvent.mouseEnter(item)
  const popover = await screen.findByText(/Option_pageAction_label|Label/)
  expect(popover).toBeInTheDocument()
  const editButtons = document.querySelectorAll("button")
  const editBtn = Array.from(editButtons).find((b) =>
    b.className.includes("group/edit-button"),
  )
  expect(editBtn).toBeTruthy()
  fireEvent.click(editBtn!)
}

describe("filePaste conversion helpers", () => {
  it("extracts selectors from paste keyboard (Ctrl+V/Cmd+V) and input steps and rejects generic click/non-paste/scroll/empty", () => {
    expect(getFilePasteTargetSelector(keyboardStep().param)).toEqual({
      selector: "#upload-target",
      selectorType: SelectorType.css,
    })
    expect(
      getFilePasteTargetSelector({
        ...(keyboardStep().param as PageAction.Keyboard),
        ctrlKey: false,
        metaKey: true,
        key: "V",
      }),
    ).toEqual({
      selector: "#upload-target",
      selectorType: SelectorType.css,
    })
    expect(
      getFilePasteTargetSelector({
        ...(keyboardStep().param as PageAction.Keyboard),
        key: "Enter",
        ctrlKey: false,
        metaKey: false,
      }),
    ).toBeNull()
    expect(getFilePasteTargetSelector(clickStep.param)).toBeNull()
    expect(getFilePasteTargetSelector(inputStep.param)).toEqual({
      selector: "textarea[name='q']",
      selectorType: SelectorType.css,
    })
    expect(getFilePasteTargetSelector(scrollStep.param)).toBeNull()
    expect(
      getFilePasteTargetSelector({
        ...(keyboardStep().param as PageAction.Keyboard),
        targetSelector: "   ",
      }),
    ).toBeNull()
  })

  it("builds a clean FilePaste param without leaking keyboard fields", () => {
    const converted = buildFilePasteParam(
      keyboardStep().param,
      "{{CapturedImage}}",
      "Paste screenshot",
    )
    expect(converted).toEqual({
      type: PAGE_ACTION_EVENT.filePaste,
      label: "Paste screenshot",
      selector: "#upload-target",
      selectorType: SelectorType.css,
      value: "{{CapturedImage}}",
      fileName: "capture.png",
      fileType: "image/png",
    })
    expect(converted).not.toHaveProperty("targetSelector")
    expect(converted).not.toHaveProperty("ctrlKey")
  })

  it("renders a Paperclip icon for filePaste instead of CircleHelp", () => {
    const { container } = render(
      <TypeIcon type={PAGE_ACTION_EVENT.filePaste} />,
    )
    const svg = container.querySelector("svg")
    expect(svg?.className.baseVal ?? svg?.getAttribute("class")).toContain(
      "paperclip",
    )
  })
})

describe("serviceWorker update() step type replacement", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("replaces param completely when changing step type from keyboard to filePaste", async () => {
    const initial = keyboardStep()
    vi.mocked(Storage.get).mockResolvedValue({
      steps: [initial],
      userVariables: [],
    })
    const response = vi.fn()
    const nextParam = buildFilePasteParam(
      initial.param,
      "{{CapturedImage}}",
    )!

    updateRecordedStep(
      { id: initial.id, partial: { delayMs: 300, param: nextParam } },
      {} as chrome.runtime.MessageSender,
      response,
    )

    await waitFor(() => expect(response).toHaveBeenCalledWith(true))
    const [, saved] = vi.mocked(Storage.set).mock.calls[0]
    expect(vi.mocked(Storage.set).mock.calls[0][0]).toBe(
      SESSION_STORAGE_KEY.PA_RECORDING,
    )
    const updatedStep = (saved as { steps: PageActionStep[] }).steps[0]
    expect(updatedStep.id).toBe(initial.id)
    expect(updatedStep.delayMs).toBe(300)
    expect(updatedStep.skipRenderWait).toBe(true)
    expect(updatedStep.param).toEqual(nextParam)
    expect(updatedStep.param).not.toHaveProperty("targetSelector")
    expect(updatedStep.param).not.toHaveProperty("key")
  })
})

describe("PageActionSection cancellable File Paste conversion", () => {
  it("cancelling conversion preserves the original recorded keyboard step", async () => {
    let getSteps: () => PageActionStep[] = () => []
    render(
      <EditorHarness
        initialSteps={[keyboardStep(), clickStep]}
        onCaptureForm={(fn) => {
          getSteps = fn
        }}
      />,
    )

    await openStepPopoverForEdit("page-action-step-keyboard")
    fireEvent.click(screen.getByTestId("page-action-convert-to-file-paste"))

    const saveButton = await screen.findByRole("button", { name: "Save" })
    expect(saveButton).toBeDisabled()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    expect(getSteps()[0].param.type).toBe(PAGE_ACTION_EVENT.keyboard)
    expect(getSteps()[0].delayMs).toBe(250)
    expect(
      screen.queryByTestId("page-action-region-capture-badge"),
    ).not.toBeInTheDocument()
  })

  it("converts Ctrl+V keyboard step to CapturedImage filePaste, preserves metadata, validates schema, and shows badge", async () => {
    let getSteps: () => PageActionStep[] = () => []
    render(
      <EditorHarness
        initialSteps={[clickStep, keyboardStep()]}
        onCaptureForm={(fn) => {
          getSteps = fn
        }}
      />,
    )

    // Badge hidden initially.
    expect(
      screen.queryByTestId("page-action-region-capture-badge"),
    ).not.toBeInTheDocument()

    await openStepPopoverForEdit("page-action-step-keyboard")
    fireEvent.click(screen.getByTestId("page-action-convert-to-file-paste"))

    // Save disabled until an attachment value is inserted.
    const saveButton = await screen.findByRole("button", { name: "Save" })
    expect(saveButton).toBeDisabled()

    // Insert {{CapturedImage}} via File Attach menu.
    fireEvent.mouseEnter(screen.getByText("File Attach"))
    const capturedItem = await screen.findByText("CapturedImage")
    fireEvent.click(capturedItem)

    await waitFor(() => expect(saveButton).not.toBeDisabled())
    fireEvent.click(saveButton)

    await waitFor(() =>
      expect(
        screen.getByTestId("page-action-region-capture-badge"),
      ).toHaveTextContent("Requires region capture"),
    )

    const steps = getSteps()
    // Position preserved (index 1).
    expect(steps[0].id).toBe("step-click")
    expect(steps[1].id).toBe("step-kbd")
    expect(steps[1].delayMs).toBe(250)
    expect(steps[1].skipRenderWait).toBe(true)
    expect(steps[1].param).toEqual({
      type: PAGE_ACTION_EVENT.filePaste,
      label: "Ctrl+v",
      selector: "#upload-target",
      selectorType: SelectorType.css,
      value: "{{CapturedImage}}",
      fileName: "capture.png",
      fileType: "image/png",
    })
    expect(steps[1].param).not.toHaveProperty("targetSelector")

    // Passes schema & JSON export/import round-trip.
    const cmd = {
      id: "cmd-test",
      title: "Upload Region",
      iconUrl: "https://example.com/icon.png",
      openMode: OPEN_MODE.PAGE_ACTION,
      pageActionOption: {
        startUrl: "https://example.com/upload",
        openMode: PAGE_ACTION_OPEN_MODE.TAB,
        steps,
        userVariables: [],
      },
    }
    const parsed = commandSchema.parse(JSON.parse(JSON.stringify(cmd)))
    expect(parsed.openMode).toBe(OPEN_MODE.PAGE_ACTION)
    if (parsed.openMode === OPEN_MODE.PAGE_ACTION) {
      expect(parsed.pageActionOption.steps[1].param.type).toBe(
        PAGE_ACTION_EVENT.filePaste,
      )
    }

    // Re-opening the converted filePaste step displays value & lets user edit to PageHtml.
    await openStepPopoverForEdit("page-action-step-filePaste")
    const valNode = await screen.findByText("{{CapturedImage}}")
    fireEvent.click(valNode)

    const textarea = (await screen.findByPlaceholderText(
      "Value...",
    )) as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: "{{PageHtml}}" } })
    fireEvent.input(textarea)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(
        screen.queryByTestId("page-action-region-capture-badge"),
      ).not.toBeInTheDocument(),
    )
    expect(
      (getSteps()[1].param as PageAction.FilePaste).value,
    ).toBe("{{PageHtml}}")
  })

  it("converts Input steps to File Paste while hiding Convert on generic Click steps", async () => {
    let getSteps: () => PageActionStep[] = () => []
    render(
      <EditorHarness
        initialSteps={[clickStep, inputStep]}
        onCaptureForm={(fn) => {
          getSteps = fn
        }}
      />,
    )

    await openStepPopoverForEdit("page-action-step-click")
    expect(
      screen.queryByTestId("page-action-convert-to-file-paste"),
    ).not.toBeInTheDocument()

    // Close click popover cleanly before hovering the input step
    const doneBtn = Array.from(document.querySelectorAll("button")).find((b) =>
      b.querySelector("svg.lucide-check"),
    )
    if (doneBtn) fireEvent.click(doneBtn)
    fireEvent.mouseLeave(screen.getByTestId("page-action-step-click"))
    await waitFor(() =>
      expect(screen.queryByText("Label")).not.toBeInTheDocument(),
    )

    await openStepPopoverForEdit("page-action-step-input")
    fireEvent.click(screen.getByTestId("page-action-convert-to-file-paste"))
    fireEvent.mouseEnter(await screen.findByText("File Attach"))
    fireEvent.click(await screen.findByText("PageHtml"))
    fireEvent.click(await screen.findByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(getSteps()[1].param.type).toBe(PAGE_ACTION_EVENT.filePaste),
    )
    expect((getSteps()[1].param as PageAction.FilePaste).selector).toBe(
      "textarea[name='q']",
    )
    expect((getSteps()[1].param as PageAction.FilePaste).value).toBe(
      "{{PageHtml}}",
    )
  })

  it("hides Convert to File Paste for scroll steps and keeps ordinary Page Actions badge-free", async () => {
    render(<EditorHarness initialSteps={[inputStep, scrollStep]} />)
    expect(
      screen.queryByTestId("page-action-region-capture-badge"),
    ).not.toBeInTheDocument()

    await openStepPopoverForEdit("page-action-step-scroll")
    expect(
      screen.queryByTestId("page-action-convert-to-file-paste"),
    ).not.toBeInTheDocument()
  })
})
