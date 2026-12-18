import { useRef, useState } from "react"
import { TextCursor } from "lucide-react"
import { t } from "@/services/i18n"
import { cn, isEmpty } from "@/lib/utils"
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion"
import { useSelectContext } from "@/hooks/useSelectContext"
import { useSelectionDemo } from "./useSelectionDemo"
import { OnboardingCallout } from "./OnboardingCallout"

type Props = {
  text: string
  // True once the user has actually selected the text (any later phase),
  // rendering it as a static, already-selected highlight instead.
  selected: boolean
  // Delay (ms) before the "select this" callout appears. Passed in rather
  // than hardcoded so callers manage it alongside their other phase-based
  // delays (see each step's `delays` object).
  calloutDelay?: number
  // Called on every press on the card, before any selection happens, so
  // callers can tell "never touched the card" apart from "tried to select
  // and failed".
  onInteract?: () => void
}

// Animated text cursor of the drag demo; the drop shadow keeps it visible
// over both the card and the highlight.
const DEMO_CURSOR_CLASS =
  "text-slate-900 dark:text-slate-100 opacity-0 filter-[drop-shadow(0_0_2px_#fff)_drop-shadow(0_1px_3px_rgba(15,23,42,.35))]"

// The sample text card shown on Steps 1-2. Demonstrates a drag across the
// whole text on a loop via useSelectionDemo(), and points an OnboardingCallout at
// the card while nothing is selected, matching every other "do this next"
// hint in the onboarding flow (see OnboardingCallout) so first-time users
// recognize this as something to select rather than something to read.
export function OnboardingTargetText({
  text,
  selected,
  calloutDelay,
  onInteract,
}: Props) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const { selectionText } = useSelectContext()
  const textRef = useRef<HTMLSpanElement>(null)
  const cursorRef = useRef<HTMLSpanElement>(null)
  const [cardElm, setCardElm] = useState<HTMLDivElement | null>(null)
  // Nothing currently selected -> still prompting the user to select the
  // sample text. Tracks live selection (not the latched `selected` prop) so
  // the hint and demo both reappear if the user deselects without running
  // a command yet.
  const showSelectHint = isEmpty(selectionText)
  const runDemo = !prefersReducedMotion && showSelectHint

  useSelectionDemo(textRef, cursorRef, runDemo)

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        ref={setCardElm}
        onPointerDown={onInteract}
        data-testid="onboarding-target-card"
        className={cn(
          "relative max-w-[560px] rounded-lg border px-[26px] py-5 text-left text-base leading-[1.9] text-slate-800 dark:text-slate-200 select-text",
          "border-slate-200 dark:border-slate-800 bg-muted/80",
          !selected &&
            !runDemo &&
            "[--onboarding-ring-color:rgba(8,47,73,0.16)] animate-onboarding-ring motion-reduce:animate-none",
        )}
      >
        <span
          ref={textRef}
          className={cn(
            "[box-decoration-break:clone] p-1",
            // `runDemo` is already false when prefers-reduced-motion is
            // on (see usePrefersReducedMotion() above), so no
            // motion-reduce: variant is needed here.
            runDemo &&
              "animate-onboarding-highlight rounded-sm dark:[--onboarding-highlight-color:var(--color-sky-800)]",
          )}
        >
          {text}
        </span>

        {runDemo && (
          <span
            ref={cursorRef}
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-0 left-0 select-none",
              DEMO_CURSOR_CLASS,
            )}
          >
            <TextCursor className="size-[18px]" strokeWidth={2} />
          </span>
        )}
      </div>

      <OnboardingCallout
        targetElm={cardElm}
        open={showSelectHint}
        openDelay={calloutDelay}
      >
        <span className="inline-flex items-center gap-1.5">
          <TextCursor className="size-3.5" strokeWidth={2} />
          {t("onboarding_selectHint")}
        </span>
      </OnboardingCallout>
    </div>
  )
}
