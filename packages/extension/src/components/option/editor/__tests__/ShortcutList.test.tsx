import { act, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { FormProvider, useForm, type UseFormReturn } from "react-hook-form"
import { ShortcutList } from "../ShortcutList"
import { OPEN_MODE, SHORTCUT_NO_SELECTION_BEHAVIOR } from "@/const"
import { TEST_IDS } from "@/testIds"

const createSettings = () => ({
  commands: [
    {
      id: "cmd-1",
      title: "Search",
      searchUrl: "https://example.com/?q=%s",
      iconUrl: "https://example.com/icon.png",
      openMode: OPEN_MODE.SIDE_PANEL,
    },
  ],
  folders: [],
  shortcuts: {
    shortcuts: [
      {
        id: "slot_1",
        commandId: "cmd-1",
        noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
      },
    ],
  },
})

type Settings = ReturnType<typeof createSettings>

let form: UseFormReturn<Settings>

function Wrapper() {
  form = useForm<Settings>({ defaultValues: createSettings() })
  return (
    <FormProvider {...form}>
      <ShortcutList control={form.control} />
    </FormProvider>
  )
}

describe("ShortcutList", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("chrome", {
      ...chrome,
      commands: {
        getAll: (callback: (commands: chrome.commands.Command[]) => void) =>
          callback([{ name: "slot_1", description: "Slot 1", shortcut: "" }]),
      },
    })
    return () => vi.unstubAllGlobals()
  })

  it("SL-01: 正常系: フォームが再読み込みされても、選択欄が作り直されない", () => {
    render(<Wrapper />)
    const testId = TEST_IDS.selectTrigger(
      "shortcuts.shortcuts.0.noSelectionBehavior",
    )
    const trigger = screen.getByTestId(testId)

    // The options page resets the form after each auto-save.
    act(() => form.reset(createSettings()))

    // The same element is kept, so a select the user has open stays open.
    expect(screen.getByTestId(testId)).toBe(trigger)
  })

  it("SL-02: appends missing slots from chrome.commands while preserving existing assignments", () => {
    vi.stubGlobal("chrome", {
      ...chrome,
      commands: {
        getAll: (callback: (commands: chrome.commands.Command[]) => void) =>
          callback([
            { name: "slot_1", description: "Command slot 1", shortcut: "" },
            { name: "slot_2", description: "Command slot 2", shortcut: "" },
            { name: "slot_3", description: "Command slot 3", shortcut: "" },
            { name: "slot_4", description: "Command slot 4", shortcut: "" },
          ]),
      },
    })

    render(<Wrapper />)

    const values = form.getValues("shortcuts.shortcuts")
    expect(values.map((s) => s.id)).toEqual([
      "slot_1",
      "slot_2",
      "slot_3",
      "slot_4",
    ])
    expect(values[0]).toEqual({
      id: "slot_1",
      commandId: "cmd-1",
      noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
    })
  })

  it("SL-03: does not mark Visual Search as Text Selection Only or show no-selection behavior", () => {
    const vsSettings = {
      commands: [
        {
          id: "vs-lens",
          title: "Google Lens",
          iconUrl: "https://example.com/lens.png",
          openMode: OPEN_MODE.VISUAL_SEARCH,
          visualSearchOption: {
            provider: "googleLens",
            openMode: OPEN_MODE.SIDE_PANEL,
          },
        },
        {
          id: "copy-1",
          title: "Copy",
          iconUrl: "https://example.com/copy.png",
          openMode: OPEN_MODE.COPY,
        },
      ],
      folders: [],
      shortcuts: {
        shortcuts: [
          {
            id: "slot_1",
            commandId: "vs-lens",
            noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
          },
        ],
      },
    }

    function VsWrapper() {
      const f = useForm({ defaultValues: vsSettings })
      return (
        <FormProvider {...f}>
          <ShortcutList control={f.control} />
        </FormProvider>
      )
    }

    render(<VsWrapper />)

    // Google Lens trigger must NOT display the "Text Selection Only" tag.
    const slotTrigger = screen.getByTestId(
      TEST_IDS.selectTrigger("shortcuts.shortcuts.0.commandId"),
    )
    expect(slotTrigger).toHaveTextContent("Google Lens")
    expect(slotTrigger).not.toHaveTextContent(
      "Option_shortcut_text_selection_only",
    )
    // Visual Search never reads selected text or clipboard, so noSelectionBehavior is hidden.
    expect(
      screen.queryByTestId(
        TEST_IDS.selectTrigger("shortcuts.shortcuts.0.noSelectionBehavior"),
      ),
    ).not.toBeInTheDocument()
  })

  it("SL-04: does not mark CapturedImage Page Action as Text Selection Only", () => {
    const imgPaSettings = {
      commands: [
        {
          id: "pa-img",
          title: "Upload Screenshot",
          iconUrl: "https://example.com/icon.png",
          openMode: OPEN_MODE.PAGE_ACTION,
          pageActionOption: {
            startUrl: "https://example.com/upload",
            openMode: "currentTab",
            steps: [
              {
                id: "s1",
                delayMs: 0,
                skipRenderWait: false,
                param: {
                  type: "filePaste",
                  label: "Attach",
                  selector: "#editor",
                  selectorType: "css",
                  value: "{{CapturedImage}}",
                  fileName: "region.png",
                  fileType: "image/png",
                },
              },
            ],
          },
        },
      ],
      folders: [],
      shortcuts: {
        shortcuts: [
          {
            id: "slot_1",
            commandId: "pa-img",
            noSelectionBehavior: SHORTCUT_NO_SELECTION_BEHAVIOR.DO_NOTHING,
          },
        ],
      },
    }

    function PaWrapper() {
      const f = useForm({ defaultValues: imgPaSettings })
      return (
        <FormProvider {...f}>
          <ShortcutList control={f.control} />
        </FormProvider>
      )
    }

    render(<PaWrapper />)
    const slotTrigger = screen.getByTestId(
      TEST_IDS.selectTrigger("shortcuts.shortcuts.0.commandId"),
    )
    expect(slotTrigger).toHaveTextContent("Upload Screenshot")
    expect(slotTrigger).not.toHaveTextContent(
      "Option_shortcut_text_selection_only",
    )
    expect(
      screen.queryByTestId(
        TEST_IDS.selectTrigger("shortcuts.shortcuts.0.noSelectionBehavior"),
      ),
    ).not.toBeInTheDocument()
  })
})
