import { useCallback, useState } from "react"
import { SelectContextProvider } from "@/providers/SelectContextProvider"
import { SelectAnchor } from "@/components/SelectAnchor"
import { Popup } from "@/components/Popup"
import { LinkSelector } from "@/components/LinkSelector"
import { useOnboardingState } from "./useOnboardingState"
import type { WelcomeDoneTrigger } from "./useOnboardingState"
import { useOnboardingVariant } from "./useOnboardingVariant"
import { useTheme, themeContext } from "@/hooks/useTheme"
import { OnboardingLayout } from "./OnboardingLayout"
import { OnboardingWelcome } from "./OnboardingWelcome"
import { StepIntro } from "./steps/StepIntro"
import { StepSearchCommand } from "./steps/StepSearchCommand"
import { StepAiPromptCommand } from "./steps/StepAiPromptCommand"
import { StepLinkPreview } from "./steps/StepLinkPreview"
import { StepCustomize } from "./steps/StepCustomize"
import { StepComplete } from "./steps/StepComplete"
import { OnboardingStep, StepPhase } from "@/types/onboarding"
import type { ExperimentVariant } from "@/services/experiments"

import "@/components/App.css"

export function OnboardingPage() {
  const variant = useOnboardingVariant()
  const theme = useTheme(document.documentElement)

  return (
    <themeContext.Provider value={theme}>
      {variant == null ? (
        // Hold a blank canvas until the A/B assignment is known (normally a
        // single chrome.storage.local read, since the service worker assigns
        // on install). Rendering a default arm first would flash the wrong
        // arm's welcome overlay at the other arm's users.
        <div className="min-h-screen bg-white dark:bg-background" />
      ) : (
        <OnboardingFlow variant={variant} />
      )}
    </themeContext.Provider>
  )
}

function OnboardingFlow({ variant }: { variant: ExperimentVariant }) {
  const onboarding = useOnboardingState(variant)
  const [positionElm, setPositionElm] = useState<Element | null>(null)

  // Every variant opens on a welcome overlay. The step below it stays
  // unmounted meanwhile, so its own entrance animations start only once the
  // greeting is out of the way.
  const isWelcome = onboarding.phase === StepPhase.WELCOME
  const { setPhase, recordWelcomeDone } = onboarding
  const goToExplain = useCallback(
    (trigger: WelcomeDoneTrigger) => {
      recordWelcomeDone(trigger)
      setPhase(StepPhase.EXPLAIN)
    },
    [setPhase, recordWelcomeDone],
  )

  return (
    <SelectContextProvider>
      <OnboardingLayout
        step={onboarding.step}
        phase={onboarding.phase}
        background={onboarding.ui.background}
        glowCenter={onboarding.ui.welcome.glowCenter}
        glowDelay={onboarding.ui.welcome.glowDelay}
        onSkip={onboarding.skip}
      >
        {!isWelcome && (
          <>
            {onboarding.step === OnboardingStep.INTRO && (
              <StepIntro onboarding={onboarding} />
            )}
            {onboarding.step === OnboardingStep.SEARCH && (
              <StepSearchCommand onboarding={onboarding} />
            )}
            {onboarding.step === OnboardingStep.AI_PROMPT && (
              <StepAiPromptCommand onboarding={onboarding} />
            )}
            {onboarding.step === OnboardingStep.LINK_PREVIEW && (
              <StepLinkPreview onboarding={onboarding} />
            )}
            {onboarding.step === OnboardingStep.CUSTOMIZE && (
              <StepCustomize onboarding={onboarding} />
            )}
            {onboarding.step === OnboardingStep.COMPLETE && (
              <StepComplete onboarding={onboarding} />
            )}
          </>
        )}
      </OnboardingLayout>

      {isWelcome && (
        <OnboardingWelcome onDone={goToExplain} ui={onboarding.ui.welcome} />
      )}

      <SelectAnchor ref={setPositionElm} />
      <Popup positionElm={positionElm} inOnboarding={true} />
      <LinkSelector />
    </SelectContextProvider>
  )
}
