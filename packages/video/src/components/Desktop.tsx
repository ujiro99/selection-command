import React from "react"
import { AbsoluteFill } from "remotion"

/** Soft desktop background behind browser windows. */
export function Desktop({ children }: { children: React.ReactNode }) {
  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(120% 120% at 0% 0%, #eef2ff 0%, #e6edf5 45%, #dff3f7 100%)",
      }}
    >
      {children}
    </AbsoluteFill>
  )
}
