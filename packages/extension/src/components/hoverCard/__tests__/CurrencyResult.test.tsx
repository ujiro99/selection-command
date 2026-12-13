import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"
import { CurrencyResult } from "../CurrencyResult"
import { HoverCardBody } from "../HoverCardBody"
import type { Conversion } from "@/services/currency/conversion"

const conversion = (ambiguous: boolean): Conversion => ({
  from: { amount: 10, currency: "USD", symbol: "$", ambiguous },
  to: "JPY",
  converted: 1600,
  rate: 160,
  date: "2026-12-11",
  source: "exchangeApi",
})

describe("CurrencyResult", () => {
  it("CR-01: 正常系: 換算前と換算後の金額、レートを表示する", () => {
    render(<CurrencyResult conversion={conversion(false)} />)
    expect(screen.getByText("$10.00")).toBeInTheDocument()
    expect(screen.getByText("≈ ¥1,600")).toBeInTheDocument()
    expect(screen.getByText("1 USD = 160 JPY")).toBeInTheDocument()
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "https://github.com/fawazahmed0/exchange-api",
    )
    expect(screen.queryByText("HoverCard_currency_assumed")).toBeNull()
  })

  it("CR-02: 正常系: 曖昧な記号ならどの通貨とみなしたかを表示する", () => {
    render(<CurrencyResult conversion={conversion(true)} />)
    expect(screen.getByText("HoverCard_currency_assumed")).toBeInTheDocument()
  })
})

describe("HoverCardBody with the currency provider", () => {
  it("CR-03: 異常系: 通貨換算のエラー文言を表示する", () => {
    render(
      <HoverCardBody
        state={{ status: "error", kind: "unavailable" }}
        provider="currency"
      />,
    )
    expect(
      screen.getByText("HoverCard_currency_unavailable"),
    ).toBeInTheDocument()
  })

  it("CR-04: 正常系: 通貨換算の読み込み中の文言を表示する", () => {
    render(<HoverCardBody state={{ status: "loading" }} provider="currency" />)
    expect(screen.getByText("HoverCard_currency_loading")).toBeInTheDocument()
  })
})
