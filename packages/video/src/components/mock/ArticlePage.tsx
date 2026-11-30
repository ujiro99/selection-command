import React from "react"
import { fonts } from "../../theme"

type ArticlePageProps = {
  site: string
  category: string
  title: string
  byline: string
  /** Article body. Use <p> elements; they get the article typography. */
  children: React.ReactNode
}

/**
 * A generic travel-blog style article used as the page the user reads.
 * The hero image is drawn with CSS gradients (an aurora over mountains).
 */
export function ArticlePage({
  site,
  category,
  title,
  byline,
  children,
}: ArticlePageProps) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        fontFamily: fonts.ui,
        color: "#1f2937",
        background: "#fff",
      }}
    >
      <header
        style={{
          height: 64,
          borderBottom: "1px solid #eef0f3",
          display: "flex",
          alignItems: "center",
          padding: "0 64px",
          gap: 32,
          fontSize: 15,
          color: "#475569",
        }}
      >
        <span style={{ fontWeight: 800, fontSize: 20, color: "#0f172a" }}>
          {site}
        </span>
        <span>Destinations</span>
        <span>Guides</span>
        <span>Photography</span>
        <span style={{ marginLeft: "auto" }}>Subscribe</span>
      </header>

      <div style={{ display: "flex", gap: 56, padding: "40px 64px 0" }}>
        <article style={{ flex: 1, maxWidth: 880 }}>
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: 1.5,
              textTransform: "uppercase",
              color: "#0e7490",
            }}
          >
            {category}
          </div>
          <h1
            style={{
              margin: "12px 0 10px",
              fontSize: 44,
              lineHeight: 1.15,
              letterSpacing: -1,
              fontWeight: 800,
              color: "#0f172a",
            }}
          >
            {title}
          </h1>
          <div style={{ fontSize: 15, color: "#64748b", marginBottom: 28 }}>
            {byline}
          </div>
          <AuroraImage />
          <div
            style={{
              marginTop: 28,
              fontSize: 21,
              lineHeight: 1.7,
              color: "#334155",
            }}
          >
            {children}
          </div>
        </article>
        <aside style={{ width: 300, paddingTop: 8 }}>
          <SidebarCard title="Best time to go" lines={[0.9, 0.7, 0.8]} />
          <SidebarCard title="Where to stay" lines={[0.8, 0.95, 0.6, 0.75]} />
          <SidebarCard title="Packing list" lines={[0.7, 0.85]} />
        </aside>
      </div>
    </div>
  )
}

function AuroraImage() {
  return (
    <div
      style={{
        position: "relative",
        height: 260,
        borderRadius: 14,
        overflow: "hidden",
        background:
          "linear-gradient(180deg, #050b1f 0%, #0b1d3a 55%, #12305a 100%)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(60% 40% at 30% 40%, rgba(52, 211, 153, 0.75), transparent 70%), radial-gradient(50% 35% at 65% 30%, rgba(45, 212, 191, 0.6), transparent 70%), radial-gradient(40% 30% at 80% 50%, rgba(167, 139, 250, 0.45), transparent 70%)",
          filter: "blur(6px)",
        }}
      />
      <svg
        viewBox="0 0 880 260"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
      >
        <path
          d="M0 260 L0 190 L110 130 L190 175 L300 100 L420 180 L520 140 L640 200 L760 120 L880 170 L880 260 Z"
          fill="#0a1428"
        />
        <path
          d="M0 260 L0 220 L150 185 L260 215 L400 175 L560 225 L700 190 L880 215 L880 260 Z"
          fill="#060d1c"
        />
      </svg>
    </div>
  )
}

function SidebarCard({ title, lines }: { title: string; lines: number[] }) {
  return (
    <div
      style={{
        border: "1px solid #eef0f3",
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 14 }}>
        {title}
      </div>
      {lines.map((w, i) => (
        <div
          key={i}
          style={{
            height: 10,
            width: `${w * 100}%`,
            background: "#eef1f5",
            borderRadius: 5,
            marginBottom: 10,
          }}
        />
      ))}
    </div>
  )
}
