import { AbsoluteFill } from "remotion"
import { TransitionSeries, linearTiming } from "@remotion/transitions"
import { ChapterTitle } from "../../components/ChapterTitle"
import { EndCard } from "../../components/EndCard"
import { sec } from "../../lib/timeline"
import { fadeThrough } from "../../lib/transitions"
import { FPS } from "../../config"
import { GoogleSearchDemo, demoTimeline } from "./GoogleSearchDemo"
import { content } from "./content"

export type GoogleSearchVideoProps = {
  /** Show the chapter card at the start (as in the LP videos). */
  showChapterTitle: boolean
  /** Show the end card with the logo and CTA. */
  showEndCard: boolean
  /** Show lower-third captions during the demo. */
  showCaptions: boolean
}

export const googleSearchDefaultProps: GoogleSearchVideoProps = {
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
  return (
    <AbsoluteFill style={{ background: "#fff" }}>
      <TransitionSeries>
        {props.showChapterTitle && (
          <TransitionSeries.Sequence durationInFrames={CHAPTER}>
            <ChapterTitle {...content.chapter} />
          </TransitionSeries.Sequence>
        )}
        {props.showChapterTitle && transition}
        <TransitionSeries.Sequence durationInFrames={demoTimeline.total}>
          <GoogleSearchDemo showCaptions={props.showCaptions} />
        </TransitionSeries.Sequence>
        {props.showEndCard && transition}
        {props.showEndCard && (
          <TransitionSeries.Sequence durationInFrames={END_CARD}>
            <EndCard />
          </TransitionSeries.Sequence>
        )}
      </TransitionSeries>
    </AbsoluteFill>
  )
}
