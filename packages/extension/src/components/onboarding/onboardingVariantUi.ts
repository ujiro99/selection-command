import type { ExperimentVariant } from "@/services/experiments"

export type OnboardingBackground = "vignette" | "glow"

// Timing and spacing of the welcome overlay (see OnboardingWelcome). Delays
// are in milliseconds from mount; class names are full Tailwind literals so
// they survive class scanning.
export type OnboardingWelcomeUi = {
  // How long the overlay stays up before advancing on its own.
  durationMs: number
  glowDelay: number
  // Center of the glow, also used as its bloom transform origin. The "glow"
  // page background uses the same center, so the two line up at handoff.
  glowCenter: string
  logoDelay: number
  messageDelay: number
  introductionDelay: number
  // Vertical gap between the logo, the greeting and the introduction.
  gapClassName: string
  // Nudges the stack upward so it sits on the glow's center.
  logoClassName: string
}

// UI differences between onboarding variants, resolved in one place so the
// layout checks a named switch (`ui.background`) instead of comparing
// variant letters itself.
export type OnboardingVariantUi = {
  // "vignette": a constant slate vignette darkening the edges of the page.
  // "glow": the welcome overlay's brand-blue radial glow, kept behind every
  // step (see OnboardingGlow). Only the page background changes: the step
  // rail and the sample text card look the same on both.
  background: OnboardingBackground
  welcome: OnboardingWelcomeUi
}

// Variant C's welcome overlay, unchanged so the control arm stays as shipped.
export const DEFAULT_WELCOME_UI: OnboardingWelcomeUi = {
  durationMs: 2200,
  glowDelay: 100,
  glowCenter: "50% 46%",
  logoDelay: 100,
  messageDelay: 300,
  introductionDelay: 600,
  gapClassName: "gap-10",
  logoClassName: "-mt-10",
}

const DEFAULT_UI: OnboardingVariantUi = {
  background: "vignette",
  welcome: DEFAULT_WELCOME_UI,
}

// Variant G is variant C with a single change: the welcome glow stays on as
// the page background behind the steps, instead of giving way to the
// vignette. Every treatment that kept the glow (D, E, F) trailed C in
// reaching the first selection (#631), so G isolates the background to test
// whether it is the cause (#635). The welcome overlay is left exactly as C's.
const VARIANT_G_UI: OnboardingVariantUi = {
  background: "glow",
  welcome: DEFAULT_WELCOME_UI,
}

export const getVariantUi = (
  variant: ExperimentVariant,
): OnboardingVariantUi => (variant === "G" ? VARIANT_G_UI : DEFAULT_UI)
