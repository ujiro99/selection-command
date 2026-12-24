import { describe, it, expect, vi, beforeEach } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { CurrencyResult } from "../CurrencyResult"
import { HoverCardBody } from "../HoverCardBody"
import { currencyProvider } from "@/services/hoverCard/providers/currency"
import type { Conversion } from "@/services/currency/conversion"

const conversion = (ambiguous: boolean): Conversion => ({
  from: { amount: 10, currency: "USD", symbol: "$", ambiguous },
  to: "JPY",
  converted: 1600,
  rate: 160,
  date: "2026-12-11",
  source: "frankfurter",
})

describe("CurrencyResult", () => {
  beforeEach(() => {
    vi.mocked(navigator.clipboard.writeText).mockReset().mockResolvedValue()
  })

  it("CR-01: 正常系: 換算前と換算後の金額、レートを表示する", () => {
    render(<CurrencyResult conversion={conversion(false)} />)
    expect(screen.getByText("$10.00")).toBeInTheDocument()
    expect(screen.getByText("≈ ¥1,600")).toBeInTheDocument()
    expect(screen.getByText("1 USD = 160 JPY")).toBeInTheDocument()
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "https://frankfurter.dev/",
    )
    expect(screen.queryByText("HoverCard_currency_assumed")).toBeNull()
    expect(screen.getByText(/\(USD\)$/)).toBeInTheDocument()
  })

  it("CR-02: 正常系: 曖昧な記号ならどの通貨とみなしたかを表示する", () => {
    render(<CurrencyResult conversion={conversion(true)} />)
    expect(screen.getByText("HoverCard_currency_assumed")).toBeInTheDocument()
  })

  it("CR-05: 正常系: コピーボタンで換算後の数値だけをコピーする", async () => {
    render(<CurrencyResult conversion={conversion(false)} />)
    fireEvent.click(
      screen.getByRole("button", { name: "HoverCard_currency_copy" }),
    )
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("1600")
    expect(
      await screen.findByRole("button", { name: "HoverCard_currency_copied" }),
    ).toBeInTheDocument()
  })

  it("CR-06: 異常系: コピーに失敗したら「コピーしました」と表示しない", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error("x"))
    render(<CurrencyResult conversion={conversion(false)} />)
    fireEvent.click(
      screen.getByRole("button", { name: "HoverCard_currency_copy" }),
    )
    await vi.waitFor(() => expect(error).toHaveBeenCalled())
    expect(
      screen.queryByRole("button", { name: "HoverCard_currency_copied" }),
    ).toBeNull()
    error.mockRestore()
  })
})

describe("HoverCardBody with the currency provider", () => {
  it("CR-03: 異常系: 通貨換算のエラー文言を表示する", () => {
    render(
      <HoverCardBody
        state={{ status: "error", kind: "unavailable" }}
        messages={currencyProvider.messages}
      />,
    )
    expect(
      screen.getByText("HoverCard_currency_unavailable"),
    ).toBeInTheDocument()
  })

  it("CR-04: 正常系: 通貨換算の読み込み中の文言を表示する", () => {
    render(
      <HoverCardBody
        state={{ status: "loading" }}
        messages={currencyProvider.messages}
      />,
    )
    expect(screen.getByText("HoverCard_currency_loading")).toBeInTheDocument()
  })
})
