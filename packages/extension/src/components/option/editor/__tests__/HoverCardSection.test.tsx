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

  const openCurrencies = (targetCurrency: string) => {
    render(<CurrencyWrapper targetCurrency={targetCurrency} />)
    fireEvent.click(screen.getByRole("combobox"))
    return screen.getByRole("combobox", { name: "Option_targetSelect_search" })
  }
  const search = (query: string) => {
    fireEvent.change(
      screen.getByRole("combobox", { name: "Option_targetSelect_search" }),
      { target: { value: query } },
    )
    return screen.queryAllByRole("option").map((o) => o.textContent)
  }

  it("HCS-05: names a currency by code, in the UI language and in its own", () => {
    render(<CurrencyWrapper targetCurrency="SEK" />)
    expect(screen.getByRole("combobox")).toHaveTextContent(
      /^SEKスウェーデン\s?クローナSvensk krona$/,
    )
  })

  it("HCS-06: names a currency once when both names are the same", () => {
    render(<CurrencyWrapper targetCurrency="JPY" />)
    expect(screen.getByRole("combobox")).toHaveTextContent(/^JPY日本円$/)
  })

  it("HCS-07: finds currencies by code, and by name in each language", () => {
    openCurrencies("JPY")
    expect(search("krw")).toHaveLength(1)
    expect(search("韓国")[0]).toMatch(/^KRW/)
    expect(search("대한민국")[0]).toMatch(/^KRW/)
    expect(search("zloty")[0]).toMatch(/^PLN/)
    expect(search("スウェーデンクローナ")[0]).toMatch(/^SEK/)
    expect(search("nothing like this")).toEqual([])
    expect(screen.getByText("Option_targetSelect_noMatch")).toBeInTheDocument()
  })

  it("HCS-08: selects the found currency with the keyboard", () => {
    const input = openCurrencies("JPY")
    search("dollar")
    // AUD is the first, then CAD.
    fireEvent.keyDown(input, { key: "ArrowDown" })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(screen.getByRole("combobox")).toHaveTextContent(/^CAD/)
  })

  it("HCS-09: Enter while composing does not select", () => {
    const input = openCurrencies("JPY")
    search("どる")
    fireEvent.keyDown(input, { key: "Enter", isComposing: true })
    expect(screen.getByRole("listbox")).toBeInTheDocument()
  })

  it("HCS-10: Escape while composing does not close the list", () => {
    const input = openCurrencies("JPY")
    fireEvent.keyDown(input, { key: "Escape", isComposing: true })
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    fireEvent.keyDown(input, { key: "Escape" })
    expect(screen.queryByRole("listbox")).toBeNull()
  })
})
