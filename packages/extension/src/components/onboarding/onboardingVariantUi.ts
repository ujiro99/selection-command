import { OnboardingStep } from "@/types/onboarding"
import type { ExperimentVariant } from "@/services/experiments"

// Timing and spacing of the welcome overlay (see OnboardingWelcome). Delays
// are in milliseconds from mount; class names are full Tailwind literals so
// they survive class scanning.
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
  // i18n key of the line under the greeting, which names how many features
  // the steps will show.
  introductionKey: string
}

// Steps a variant walks the user through, in order, before COMPLETE. The
// progress indicator counts these, and each step's "Next" button moves to
// the one after it (see useOnboardingState's goToNextStep()).
export type OnboardingFlowSteps = readonly OnboardingStep[]

// UI differences between onboarding variants, resolved in one place so the
// steps check named switches (`ui.steps`, `ui.welcome`) instead of comparing
// variant letters themselves.
export type OnboardingVariantUi = {
  steps: OnboardingFlowSteps
  welcome: OnboardingWelcomeUi
  // Whether the completion screen introduces the features the flow left out
  // (Link Preview and customization) in place of their own steps.
  completeIntroducesMore: boolean
}

// Variant C's welcome overlay, unchanged so the control arm stays as shipped.
export const DEFAULT_WELCOME_UI: OnboardingWelcomeUi = {
  durationMs: 2200,
  logoDelay: 100,
  messageDelay: 300,
  introductionDelay: 600,
  gapClassName: "gap-10",
  logoClassName: "-mt-10",
  introductionKey: "onboarding_welcomeIntroduction",
}

const DEFAULT_UI: OnboardingVariantUi = {
  steps: [
    OnboardingStep.SEARCH,
    OnboardingStep.AI_PROMPT,
    OnboardingStep.LINK_PREVIEW,
    OnboardingStep.CUSTOMIZE,
  ],
  welcome: DEFAULT_WELCOME_UI,
  completeIntroducesMore: false,
}

// Variant H is variant C cut down to its first two hands-on steps. Only
// about a third of the users who select the Step 1 text go on to complete
// the flow (#631, #663), so H drops Link Preview and Customize - two more
// screens and another round trip to a popup window - and introduces both on
// the completion screen instead. The welcome overlay promises two features
// instead of three to match.
const VARIANT_H_UI: OnboardingVariantUi = {
  steps: [OnboardingStep.SEARCH, OnboardingStep.AI_PROMPT],
  welcome: {
    ...DEFAULT_WELCOME_UI,
    introductionKey: "onboarding_welcomeIntroductionTwo",
  },
  completeIntroducesMore: true,
}

export const getVariantUi = (
  variant: ExperimentVariant,
): OnboardingVariantUi => (variant === "H" ? VARIANT_H_UI : DEFAULT_UI)
