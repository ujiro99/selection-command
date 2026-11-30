import { Camera, Mic, Search, X } from "lucide-react"
import { GoogleWordmark } from "../icons"
import { fonts } from "../../theme"

export type SerpResult = {
  site: string
  url: string
  title: string
  snippet: string
  /** Favicon background color (a letter avatar is drawn). */
  color: string
}

type GoogleSerpProps = {
  query: string
  results: SerpResult[]
  /**
   * 0..1 reveal of the results. Each result fades in slightly after the
   * previous one, as if the page were loading.
   */
  reveal: number
  /** Vertical scroll in px. */
  scroll?: number
}

const TABS = ["All", "Images", "Videos", "News", "Maps", "More"]

/** Reveal timing of the results, as fractions of `reveal`. */
const RESULT_START = 0.2
const RESULT_DURATION = 0.35
const RESULT_STAGGER = 0.12

/**
 * Simplified Google search results page, sized for the popup window.
 * Content is illustrative; it is not a copy of real results.
 */
export function GoogleSerp({
  query,
  results,
  reveal,
  scroll = 0,
}: GoogleSerpProps) {
  const headerIn = Math.min(1, reveal * 3)
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "#fff",
        fontFamily: fonts.web,
        color: "#202124",
        overflow: "hidden",
      }}
    >
      <div style={{ transform: `translateY(${-scroll}px)` }}>
        <div style={{ padding: "18px 20px 0", opacity: headerIn }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <GoogleWordmark fontSize={24} />
            <div
              style={{
                flex: 1,
                height: 40,
                borderRadius: 20,
                border: "1px solid #dfe1e5",
                boxShadow: "0 1px 4px rgba(32,33,36,0.12)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "0 14px",
                fontSize: 15,
                marginRight: 90,
              }}
            >
              <span style={{ flex: 1 }}>{query}</span>
              <X size={16} color="#70757a" />
              <Mic size={16} color="#4285f4" />
              <Camera size={16} color="#34a853" />
              <Search size={16} color="#4285f4" />
            </div>
          </div>
          <div
            style={{
              display: "flex",
              gap: 22,
              marginTop: 14,
              fontSize: 13,
              color: "#5f6368",
              borderBottom: "1px solid #ebebeb",
            }}
          >
            {TABS.map((tab, i) => (
              <span
                key={tab}
                style={{
                  paddingBottom: 10,
                  color: i === 0 ? "#1a0dab" : undefined,
                  borderBottom: i === 0 ? "3px solid #1a73e8" : undefined,
                  fontWeight: i === 0 ? 500 : 400,
                }}
              >
                {tab}
              </span>
            ))}
          </div>
        </div>

        <div style={{ padding: "8px 20px 20px" }}>
          <div
            style={{
              fontSize: 12,
              color: "#70757a",
              margin: "6px 0 14px",
              opacity: headerIn,
            }}
          >
            About 48,300,000 results (0.31 seconds)
          </div>
          {results.map((r, i) => {
            // Stagger: result i is revealed over [start, start + duration].
            // The step shrinks with many results so the last one still
            // finishes by reveal = 1.
            const step =
              results.length > 1
                ? Math.min(
                    RESULT_STAGGER,
                    (1 - RESULT_START - RESULT_DURATION) / (results.length - 1),
                  )
                : 0
            const start = RESULT_START + i * step
            const t = Math.min(
              1,
              Math.max(0, (reveal - start) / RESULT_DURATION),
            )
            return (
              <div
                key={i}
                style={{
                  marginBottom: 22,
                  opacity: t,
                  transform: `translateY(${(1 - t) * 8}px)`,
                }}
              >
                <ResultItem result={r} />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ResultItem({ result }: { result: SerpResult }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: "50%",
            background: "#f1f3f4",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: result.color,
              color: "#fff",
              fontSize: 11,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {result.site[0]}
          </span>
        </div>
        <div style={{ lineHeight: 1.3 }}>
          <div style={{ fontSize: 13 }}>{result.site}</div>
          <div style={{ fontSize: 12, color: "#4d5156" }}>{result.url}</div>
        </div>
      </div>
      <div
        style={{
          marginTop: 6,
          fontSize: 19,
          color: "#1a0dab",
          lineHeight: 1.3,
        }}
      >
        {result.title}
      </div>
      <div
        style={{
          marginTop: 4,
          fontSize: 13.5,
          lineHeight: 1.55,
          color: "#4d5156",
        }}
      >
        {result.snippet}
      </div>
    </div>
  )
}
