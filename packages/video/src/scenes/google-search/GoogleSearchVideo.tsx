import { AbsoluteFill } from "remotion"
import { TransitionSeries, linearTiming } from "@remotion/transitions"
import { ChapterTitle } from "../../components/ChapterTitle"
import { EndCard } from "../../components/EndCard"
import { sec } from "../../lib/timeline"
import { fadeThrough } from "../../lib/transitions"
import { FPS } from "../../config"
import { collectText, loadLocaleFonts } from "../../i18n/fonts"
import { LocaleProvider, type Locale } from "../../i18n/locale"
import { GoogleSearchDemo, demoTimeline } from "./GoogleSearchDemo"
import { copy } from "./content"

// Fetch only the CJK font chunks that the translated copy uses.
loadLocaleFonts({ ja: collectText(copy.ja), zh: collectText(copy.zh) })

export type GoogleSearchVideoProps = {
  /** Language of the titles and captions. */
  locale: Locale
  /** Show the chapter card at the start (as in the LP videos). */
  showChapterTitle: boolean
  /** Show the end card with the logo and CTA. */
  showEndCard: boolean
  /** Show lower-third captions during the demo. */
  showCaptions: boolean
}

export const googleSearchDefaultProps: GoogleSearchVideoProps = {
  locale: "en",
  showChapterTitle: true,
  showEndCard: true,
  showCaptions: true,
}

const CHAPTER = sec(2, FPS)
const END_CARD = sec(3, FPS)
const TRANSITION = sec(0.5, FPS)

/** Total length, used by the composition (see calculateMetadata in Root). */
export function googleSearchDuration(props: GoogleSearchVideoProps): number {
  let total = demoTimeline.total
  if (props.showChapterTitle) total += CHAPTER - TRANSITION
  if (props.showEndCard) total += END_CARD - TRANSITION
  return total
}

export function GoogleSearchVideo(props: GoogleSearchVideoProps) {
  const transition = (
    <TransitionSeries.Transition
      presentation={fadeThrough()}
      timing={linearTiming({ durationInFrames: TRANSITION })}
    />
  )
  const text = copy[props.locale]
  return (
    <LocaleProvider locale={props.locale}>
      <AbsoluteFill style={{ background: "#fff" }}>
        <TransitionSeries>
          {props.showChapterTitle && (
            <TransitionSeries.Sequence durationInFrames={CHAPTER}>
              <ChapterTitle {...text.chapter} />
            </TransitionSeries.Sequence>
          )}
          {props.showChapterTitle && transition}
          <TransitionSeries.Sequence durationInFrames={demoTimeline.total}>
            <GoogleSearchDemo showCaptions={props.showCaptions} />
          </TransitionSeries.Sequence>
          {props.showEndCard && transition}
          {props.showEndCard && (
            <TransitionSeries.Sequence durationInFrames={END_CARD}>
              <EndCard {...text.endCard} />
            </TransitionSeries.Sequence>
          )}
        </TransitionSeries>
      </AbsoluteFill>
    </LocaleProvider>
  )
}
