import { render, screen, fireEvent } from "@testing-library/react"
import { describe, it, expect, vi } from "vitest"
import { Dialog } from "../Dialog"
import { TEST_IDS } from "@/testIds"

vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
}))

const renderDialog = (onClose = vi.fn()) => {
  render(
    <Dialog
      open={true}
      onClose={onClose}
      title="Title"
      description={() => "Description"}
      okText="OK"
    />,
  )
  return onClose
}

describe("Dialog", () => {
  it("DL-01: 正常系: OK と Cancel は type=button で、押すと結果を返す", () => {
    const onClose = renderDialog()
    const ok = screen.getByTestId(TEST_IDS.optionDialogOk)
    const cancel = screen.getByTestId(TEST_IDS.optionDialogCancel)
    expect(ok).toHaveAttribute("type", "button")
    expect(cancel).toHaveAttribute("type", "button")

    fireEvent.click(ok)
    expect(onClose).toHaveBeenLastCalledWith(true)
    fireEvent.click(cancel)
    expect(onClose).toHaveBeenLastCalledWith(false)
  })
})
