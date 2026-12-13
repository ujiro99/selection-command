"use client"

import { useEffect, useState } from "react"
import css from "./test.module.css"
import {
  AMBIGUOUS_SAMPLES,
  FORMAT_SAMPLES,
  PAGE_LANGUAGES,
  SUPPORTED_CURRENCY_SAMPLES,
  UNSUPPORTED_SAMPLES,
  type CurrencySample,
} from "./currencySamples"

const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" })

/**
 * One amount in a cell of its own, so that a triple click selects just it.
 */
function Sample({ text }: { text: string }) {
  return <span className={css.sample}>{text}</span>
}

function SampleTable({ samples }: { samples: CurrencySample[] }) {
  return (
    <table className={css.table}>
      <thead>
        <tr>
          <th>Sample</th>
          <th>Read as</th>
          <th>Note</th>
        </tr>
      </thead>
      <tbody>
        {samples.map((s) => (
          <tr key={s.text}>
            <td>
              <Sample text={s.text} />
            </td>
            <td>{s.currency ? `${s.currency} ${s.amount}` : "No amount"}</td>
            <td>{s.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * Buttons that set the page's lang attribute, which tells the extension
 * what an ambiguous symbol such as "$" means. Nothing is set until one is
 * clicked: the e2e tests run with the page as it is.
 */
function PageLanguageButtons() {
  const [lang, setLang] = useState<string | null>(null)

  useEffect(() => {
    setLang(document.documentElement.lang)
  }, [])

  const apply = (value: string) => {
    if (value) document.documentElement.lang = value
    else document.documentElement.removeAttribute("lang")
    setLang(value)
  }

  return (
    <div className={css.wrapRow}>
      <span>
        Page lang:{" "}
        <code data-testid="currencyPageLang">{lang || "(none)"}</code>
      </span>
      {PAGE_LANGUAGES.map((value) => (
        <button
          key={value || "none"}
          type="button"
          className={css.button}
          aria-pressed={lang === value}
          onClick={() => apply(value)}
        >
          {value || "none"}
        </button>
      ))}
    </div>
  )
}

/**
 * Amounts of money to check the currency conversion command by hand: every
 * currency it converts into, ways of writing amounts, ambiguous symbols, and
 * selections it does not convert.
 */
export function CurrencySamples() {
  return (
    <section className={css.section}>
      <h3 className={css.heading}>Currency Conversion Samples</h3>
      <p className={css.description}>
        Select an amount (a triple click selects one cell) and check the
        currency command: its label shows the converted amount, and hovering it
        shows the details. An amount already in the target currency disables the
        command.
      </p>

      <h4 className={css.subheading}>Supported currencies</h4>
      <table className={css.table}>
        <thead>
          <tr>
            <th>Code</th>
            <th>Currency</th>
            <th>With a symbol</th>
            <th>With the code</th>
          </tr>
        </thead>
        <tbody>
          {SUPPORTED_CURRENCY_SAMPLES.map((s) => (
            <tr key={s.code}>
              <td>{s.code}</td>
              <td>{currencyNames.of(s.code)}</td>
              <td>
                {s.withSymbol.length === 0 ? (
                  <span className={css.muted}>(code only)</span>
                ) : (
                  <div className={css.samples}>
                    {s.withSymbol.map((text) => (
                      <Sample key={text} text={text} />
                    ))}
                  </div>
                )}
              </td>
              <td>
                <Sample text={s.withCode} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4 className={css.subheading}>Formats</h4>
      <SampleTable samples={FORMAT_SAMPLES} />

      <h4 className={css.subheading}>Ambiguous symbols</h4>
      <p className={css.description}>
        The page&apos;s lang attribute decides the currency. This page sets no
        lang by default (&quot;none&quot;); change it, then select the amount
        again.
      </p>
      <PageLanguageButtons />
      <table className={css.table}>
        <thead>
          <tr>
            <th>Sample</th>
            <th>Expected</th>
          </tr>
        </thead>
        <tbody>
          {AMBIGUOUS_SAMPLES.map((s) => (
            <tr key={s.text}>
              <td>
                <Sample text={s.text} />
              </td>
              <td>{s.note}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4 className={css.subheading}>Not converted</h4>
      <SampleTable samples={UNSUPPORTED_SAMPLES} />
    </section>
  )
}
