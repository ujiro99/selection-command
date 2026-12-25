/**
 * Exchange rates for the currency conversion.
 *
 * One table of rates against the US dollar is fetched in the service worker
 * and kept in local storage for a day; amounts are converted locally. The
 * selected text is never sent: only the table is requested.
 */

/** Where a rate table came from, shown in the card. */
export type ExchangeRateSource = "frankfurter" | "exchangeApi"

export type ExchangeRates = {
  /** Date the rates are for, as the source tells it: "2026-12-11". */
  date: string
  /**
   * Date of each currency's rate, when the source tells them one by one:
   * Frankfurter updates each currency as its central banks publish.
   */
  dates?: Record<string, string>
  /** When it was fetched, in ms since the epoch. */
  fetchedAt: number
  source: ExchangeRateSource
  /** Units of each currency per US dollar, keyed by ISO code; USD is 1. */
  rates: Record<string, number>
}

export type FetchExchangeRatesResult =
  { status: "ok"; data: ExchangeRates } | { status: "error"; message: string }

/** A fetched table is used without asking again for this long. */
export const EXCHANGE_RATES_FRESH_MS = 12 * 60 * 60 * 1000

/** When no table can be fetched, an older one is used up to this age. */
export const EXCHANGE_RATES_STALE_MAX_MS = 7 * 24 * 60 * 60 * 1000

/** Where the rates come from, named and linked in the card. */
export const EXCHANGE_RATE_SOURCES: Record<
  ExchangeRateSource,
  { name: string; url: string }
> = {
  frankfurter: { name: "Frankfurter", url: "https://frankfurter.dev/" },
  exchangeApi: {
    name: "fawazahmed0/exchange-api",
    url: "https://github.com/fawazahmed0/exchange-api",
  },
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v != null && typeof v === "object" && !Array.isArray(v)

/** Rates keyed by uppercase ISO code, without non-currency entries. */
function normalizeRates(raw: Record<string, unknown>): Record<string, number> {
  const rates: Record<string, number> = {}
  for (const [code, value] of Object.entries(raw)) {
    if (!/^[a-zA-Z]{3}$/.test(code)) continue
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
      continue
    rates[code.toUpperCase()] = value
  }
  rates.USD = 1
  return rates
}

/** Whether a stored value is a usable rate table. */
export function isExchangeRates(v: unknown): v is ExchangeRates {
  return (
    isRecord(v) &&
    typeof v.date === "string" &&
    typeof v.fetchedAt === "number" &&
    typeof v.source === "string" &&
    Object.hasOwn(EXCHANGE_RATE_SOURCES, v.source) &&
    isRecord(v.rates) &&
    (v.dates === undefined || isRecord(v.dates))
  )
}

type ParsedRates = {
  date: string
  dates?: Record<string, string>
  rates: Record<string, unknown>
}

type Endpoint = {
  source: ExchangeRateSource
  url: string
  /** The date and the rates per US dollar, or null if unexpected. */
  parse: (json: unknown) => ParsedRates | null
}

/** Frankfurter v2 answers a list with one row, and one date, per currency. */
const parseFrankfurter = (json: unknown): ParsedRates | null => {
  if (!Array.isArray(json)) return null
  const dates: Record<string, string> = {}
  const rates: Record<string, unknown> = {}
  let latest = ""
  for (const row of json) {
    if (
      !isRecord(row) ||
      row.base !== "USD" ||
      typeof row.quote !== "string" ||
      typeof row.date !== "string"
    )
      continue
    // The base is always 1: its date says nothing about a rate.
    if (row.quote === "USD") continue
    rates[row.quote] = row.rate
    dates[row.quote] = row.date
    if (row.date > latest) latest = row.date
  }
  return latest ? { date: latest, dates, rates } : null
}

const parseExchangeApi = (json: unknown): ParsedRates | null =>
  isRecord(json) && typeof json.date === "string" && isRecord(json.usd)
    ? { date: json.date, rates: json.usd }
    : null

/**
 * Tried in order. None needs a key, and each covers about 200 currencies.
 * Frankfurter blends the rates of central banks and updates during the day,
 * so it is often a day ahead of fawazahmed0/exchange-api, which publishes
 * once a day. The Cloudflare mirror of the latter serves the same files when
 * jsDelivr fails.
 */
const ENDPOINTS: Endpoint[] = [
  {
    source: "frankfurter",
    url: "https://api.frankfurter.dev/v2/rates?base=USD",
    parse: parseFrankfurter,
  },
  {
    source: "exchangeApi",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
    parse: parseExchangeApi,
  },
  {
    source: "exchangeApi",
    url: "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json",
    parse: parseExchangeApi,
  },
]

// Give up on a stalled request so that the next endpoint is tried.
const FETCH_TIMEOUT_MS = 8_000

/**
 * Fetch the rate table from the first endpoint that answers.
 * Runs in the service worker, which can fetch regardless of the page's CORS
 * and CSP.
 */
export async function fetchExchangeRates(): Promise<FetchExchangeRatesResult> {
  const errors: string[] = []
  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint.url, {
        // The responses may be cached for up to a day (Frankfurter) or a week
        // (jsDelivr): ask the server whether there is a newer table.
        cache: "no-cache",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (!res.ok) {
        errors.push(`${endpoint.url}: HTTP ${res.status}`)
        continue
      }
      const parsed = endpoint.parse(await res.json())
      if (parsed == null) {
        errors.push(`${endpoint.url}: unexpected response`)
        continue
      }
      const rates = normalizeRates(parsed.rates)
      // USD is always there: a table with nothing else converts nothing.
      if (Object.keys(rates).length < 2) {
        errors.push(`${endpoint.url}: no rates`)
        continue
      }
      return {
        status: "ok",
        data: {
          ...parsed,
          rates,
          fetchedAt: Date.now(),
          source: endpoint.source,
        },
      }
    } catch (e) {
      errors.push(`${endpoint.url}: ${String(e)}`)
    }
  }
  return { status: "error", message: errors.join("; ") }
}

/**
 * Units of a currency per unit of another, or null when either is not in
 * the table.
 */
export function rateBetween(
  rates: ExchangeRates,
  from: string,
  to: string,
): number | null {
  const fromRate = rates.rates[from]
  const toRate = rates.rates[to]
  return fromRate == null || toRate == null ? null : toRate / fromRate
}

/**
 * Date of the rate between two currencies: the older of the two when the
 * source dates each currency.
 */
export function rateDate(
  rates: ExchangeRates,
  from: string,
  to: string,
): string {
  const dates = [rates.dates?.[from], rates.dates?.[to]].filter(
    (d): d is string => d != null,
  )
  return dates.length > 0 ? dates.sort()[0] : rates.date
}
