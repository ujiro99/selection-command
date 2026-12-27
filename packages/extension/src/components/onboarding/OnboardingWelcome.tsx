import { useCallback, useEffect, useRef, useState } from "react"
import clsx from "clsx"
import { t } from "@/services/i18n"
import { OnboardingFadeIn } from "./OnboardingFadeIn"
import { OnboardingGlow } from "./OnboardingGlow"
import {
  DEFAULT_WELCOME_UI,
  type OnboardingWelcomeCopy,
  type OnboardingWelcomeUi,
} from "./onboardingVariantUi"
import { Logo } from "@/components/brand/Logo"
import type { WelcomeDoneTrigger } from "./useOnboardingState"

/** How long variant C's overlay stays up before advancing on its own. */
export const WELCOME_DURATION_MS = DEFAULT_WELCOME_UI.durationMs

// Message keys of the heading and the line under it, per welcome copy.
const COPY_KEYS: Record<
  OnboardingWelcomeCopy,
  { message: string; introduction: string }
> = {
  thanks: {
    message: "onboarding_welcomeMessage",
    introduction: "onboarding_welcomeIntroduction",
  },
  value: {
    message: "onboarding_welcomeValueMessage",
    introduction: "onboarding_welcomeValueIntroduction",
  },
}

/** Keep in sync with the onboarding-blur-out duration in tailwind.config.js. */
const EXIT_DURATION_MS = 320

type Props = {
  // Called once the exit animation has finished, with whether the overlay
  // advanced on its own timer or was clicked away.
  onDone: (trigger: WelcomeDoneTrigger) => void
  // Per-variant timing and spacing; defaults to variant C's.
  ui?: OnboardingWelcomeUi
}

// The opening beat of every variant: the brand mark and a short greeting,
// then straight into the first step. Rendered as an opaque full-screen
// overlay so the layout chrome (progress pills, Skip) stays hidden until
// the greeting is done. Advances on its own after `ui.durationMs`, or immediately
// when the user clicks - there is nothing to read here, so making people
// wait out the timer would just be a second thing to sit through.
export function OnboardingWelcome({ onDone, ui = DEFAULT_WELCOME_UI }: Props) {
  const [exiting, setExiting] = useState(false)
  const copyKeys = COPY_KEYS[ui.copy]
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const finishedRef = useRef(false)

  // Read through a ref so `finish` - and with it the auto-advance effect
  // below - stays referentially stable. Callers pass an inline callback, so
  // depending on `onDone` directly would clear and restart the pending 2s
  // timer on every re-render of the parent, and a busy parent could keep
  // the overlay up indefinitely.
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    onDoneRef.current = onDone
  }, [onDone])

  const finish = useCallback((trigger: WelcomeDoneTrigger) => {
    if (finishedRef.current) return
    finishedRef.current = true
    setExiting(true)
    timersRef.current.push(
      setTimeout(() => onDoneRef.current(trigger), EXIT_DURATION_MS),
    )
  }, [])

  useEffect(() => {
    timersRef.current.push(setTimeout(() => finish("auto"), ui.durationMs))
    return () => {
      timersRef.current.forEach(clearTimeout)
      timersRef.current = []
    }
  }, [finish, ui.durationMs])

  return (
    <button
      type="button"
      autoFocus
      onClick={() => finish("click")}
      aria-label={t("onboarding_welcomeContinue")}
      data-testid="onboarding-welcome"
      className={clsx(
        "outline-none fixed inset-0 z-30 flex cursor-default flex-col items-center justify-center overflow-hidden bg-background",
        ui.gapClassName,
        exiting && "animate-onboarding-blur-out motion-reduce:animate-none",
      )}
    >
      {/* Negative z-index keeps the glow above the white background but
          behind the greeting, even when the animations are disabled. */}
      <OnboardingGlow
        data-testid="onboarding-welcome-glow"
        className="absolute -z-10"
      />
      <OnboardingFadeIn
        effect="blur"
        delay={ui.logoDelay}
        className={ui.logoClassName}
      >
        <Logo variant="xl" />
      </OnboardingFadeIn>
      <OnboardingFadeIn effect="blur" delay={ui.messageDelay}>
        <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {t(copyKeys.message)}
        </p>
      </OnboardingFadeIn>
      <OnboardingFadeIn effect="blur" delay={ui.introductionDelay}>
        <p className="text-2xl font-normal text-slate-900 dark:text-slate-100">
          {t(copyKeys.introduction)}
        </p>
      </OnboardingFadeIn>
    </button>
  )
}
