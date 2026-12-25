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
})
