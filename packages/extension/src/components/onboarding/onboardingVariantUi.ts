import type { ExperimentVariant } from "@/services/experiments"

// Which copy the welcome overlay shows (see OnboardingWelcome).
// "thanks": a thank-you heading and an invitation to try "3 key features".
// "value": what the user gets from the extension, and how long trying it
// here takes.
export type OnboardingWelcomeCopy = "thanks" | "value"

// Timing, spacing and copy of the welcome overlay (see OnboardingWelcome).
// Delays are in milliseconds from mount; class names are full Tailwind
// literals so they survive class scanning.
export type OnboardingWelcomeUi = {
  // How long the overlay stays up before advancing on its own.
  durationMs: number
  logoDelay: number
  messageDelay: number
  introductionDelay: number
  // Vertical gap between the logo, the greeting and the introduction.
  gapClassName: string
  // Nudges the stack upward so it sits on the glow's center.
  logoClassName: string
  copy: OnboardingWelcomeCopy
}

// UI differences between onboarding variants, resolved in one place so
// components check a named switch (`ui.welcome.copy`) instead of comparing
// variant letters themselves.
export type OnboardingVariantUi = {
  welcome: OnboardingWelcomeUi
}

// Variant C's welcome overlay, unchanged so the control arm stays as shipped.
export const DEFAULT_WELCOME_UI: OnboardingWelcomeUi = {
  durationMs: 2200,
  logoDelay: 100,
  messageDelay: 300,
  introductionDelay: 600,
  gapClassName: "gap-10",
  logoClassName: "-mt-10",
  copy: "thanks",
}

const DEFAULT_UI: OnboardingVariantUi = {
  welcome: DEFAULT_WELCOME_UI,
}

// Variant H is variant C with a single change: the welcome overlay's copy.
// Most users who leave the onboarding do so on Step 1 without touching its
// sample card, and C's greeting tells them neither what they get nor how
// long it takes. H states both, to test whether the greeting frames Step 1
// as something worth doing right away. Timing, layout and every step after
// the overlay are C's.
const VARIANT_H_UI: OnboardingVariantUi = {
  welcome: { ...DEFAULT_WELCOME_UI, copy: "value" },
}

export const getVariantUi = (
  variant: ExperimentVariant,
): OnboardingVariantUi => (variant === "H" ? VARIANT_H_UI : DEFAULT_UI)
