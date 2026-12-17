import { describe, it, expect } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { useForm } from "react-hook-form"
import { Form } from "@/components/ui/form"
import { SwitchField, type SwitchStateLabels } from "../SwitchField"

const LABELS: SwitchStateLabels = { on: "Send", off: "Don't send" }

const TestForm = ({
  enabled,
  stateLabels,
}: {
  enabled?: boolean
  stateLabels?: SwitchStateLabels
}) => {
  const form = useForm({ defaultValues: { enabled } })
  return (
    <Form {...form}>
      <SwitchField
        control={form.control}
        name="enabled"
        formLabel="Enabled"
        fallbackValue={true}
        stateLabels={stateLabels}
      />
    </Form>
  )
}

// Both labels are rendered to keep the width; the inactive one is invisible.
const isShown = (text: string) =>
  !screen.getByText(text).classList.contains("invisible")

describe("SwitchField state labels", () => {
  it("SF-01: shows the label of the current state", () => {
    render(<TestForm enabled={false} stateLabels={LABELS} />)

    expect(isShown("Don't send")).toBe(true)
    expect(isShown("Send")).toBe(false)
  })

  it("SF-02: follows the switch when it is toggled", () => {
    render(<TestForm enabled={false} stateLabels={LABELS} />)

    fireEvent.click(screen.getByRole("switch"))

    expect(isShown("Send")).toBe(true)
    expect(isShown("Don't send")).toBe(false)
  })

  it("SF-03: uses the fallback value while the value is unset", () => {
    render(<TestForm stateLabels={LABELS} />)

    expect(isShown("Send")).toBe(true)
  })

  it("SF-04: shows no state label unless one is given", () => {
    render(<TestForm enabled={true} />)

    expect(screen.queryByText("Send")).toBeNull()
    expect(screen.queryByText("Don't send")).toBeNull()
  })

  it("SF-05: toggles when the state label is clicked", () => {
    render(<TestForm enabled={false} stateLabels={LABELS} />)

    fireEvent.click(screen.getByText("Don't send"))

    expect(screen.getByRole("switch")).toBeChecked()
    expect(isShown("Send")).toBe(true)
  })
})

describe("SwitchField label", () => {
  it("SF-06: does not toggle when the field label is clicked", () => {
    render(<TestForm enabled={false} stateLabels={LABELS} />)

    fireEvent.click(screen.getByText("Enabled"))

    expect(screen.getByRole("switch")).not.toBeChecked()
  })

  it("SF-07: the field label still names the switch", () => {
    render(<TestForm enabled={false} stateLabels={LABELS} />)

    expect(screen.getByRole("switch", { name: "Enabled" })).toBeTruthy()
  })
})
