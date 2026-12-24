import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { useForm, FormProvider } from "react-hook-form"
import { HoverCardSection } from "../HoverCardSection"

vi.mock("@/services/i18n", () => ({
  t: (key: string) => key,
  getUILanguage: () => "ja",
}))

function CurrencyWrapper({ targetCurrency }: { targetCurrency: string }) {
  const form = useForm({
    defaultValues: {
      hoverCardOption: { provider: "currency", targetCurrency },
    },
  })
  return (
    <FormProvider {...form}>
      <HoverCardSection form={form} />
    </FormProvider>
  )
}

function TestWrapper({ wordLookup }: { wordLookup?: boolean }) {
  const form = useForm({
    defaultValues: {
      hoverCardOption: { provider: "translate", wordLookup },
    },
  })
  return (
    <FormProvider {...form}>
      <HoverCardSection form={form} />
    </FormProvider>
  )
}

describe("HoverCardSection", () => {
  it("HCS-01: says that the word is sent to Wiktionary", () => {
    render(<TestWrapper />)
    expect(
      screen.getByText("Option_hoverCardWordLookup_desc"),
    ).toBeInTheDocument()
  })

  it("HCS-02: recommends the dictionary while it is off", () => {
    render(<TestWrapper />)
    expect(screen.getByRole("switch")).not.toBeChecked()
    expect(
      screen.getByText("Option_hoverCardWordLookup_recommend"),
    ).toBeInTheDocument()
  })

  it("HCS-03: hides the recommendation once it is turned on", () => {
    render(<TestWrapper />)
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.getByRole("switch")).toBeChecked()
    expect(
      screen.queryByText("Option_hoverCardWordLookup_recommend"),
    ).toBeNull()
  })

  it("HCS-04: shows the system language by default", () => {
    render(<TestWrapper wordLookup />)
    expect(
      screen.getByText("Option_hoverCardTargetLanguage_system"),
    ).toBeInTheDocument()
  })

  it("HCS-05: names a currency by code, in its own language and in the UI language", () => {
    render(<CurrencyWrapper targetCurrency="SEK" />)
    expect(screen.getByRole("combobox")).toHaveTextContent(
      /^SEK · Svensk krona \(スウェーデン\s?クローナ\)$/,
    )
  })

  it("HCS-06: names a currency once when both names are the same", () => {
    render(<CurrencyWrapper targetCurrency="JPY" />)
    expect(screen.getByRole("combobox")).toHaveTextContent(/^JPY · 日本円$/)
  })
})
