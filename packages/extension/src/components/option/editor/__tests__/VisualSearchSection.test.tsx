import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { FormProvider, useForm } from "react-hook-form"
import { OPEN_MODE } from "@/const"
import { VisualSearchSection } from "../VisualSearchSection"

function Wrapper() {
  const form = useForm({
    defaultValues: {
      openMode: OPEN_MODE.VISUAL_SEARCH,
      visualSearchOption: {
        provider: "googleLens",
        openMode: OPEN_MODE.SIDE_PANEL,
      },
    },
  })
  return (
    <FormProvider {...form}>
      <VisualSearchSection form={form} />
    </FormProvider>
  )
}

describe("VisualSearchSection", () => {
  it("renders provider selector and output destination toggle", () => {
    render(<Wrapper />)
    expect(screen.getByText("Option_visualSearch_provider")).toBeInTheDocument()
    expect(screen.getByText("Option_visualSearch_provider_googleLens")).toBeInTheDocument()
    expect(screen.getByText("Option_visualSearch_openMode")).toBeInTheDocument()
    expect(
      screen.getByRole("radio", { name: "Option_openMode_sidePanel" }),
    ).toHaveAttribute("aria-checked", "true")
  })
})
