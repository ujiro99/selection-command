import type {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions"
import { AbsoluteFill, interpolate } from "remotion"

type FadeThroughProps = {
  color: string
  /** Part of the transition (0..1) used by the fade-out. */
  split: number
}

/**
 * The outgoing scene fades out to `color` until `split`, then the incoming
 * scene fades in. Unlike a crossfade, two scenes never overlap.
 */
function FadeThroughPresentation({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}: TransitionPresentationComponentProps<FadeThroughProps>) {
  const { split } = passedProps
  const p = presentationProgress
  // interpolate() needs a non-empty input range, so handle split 0 / 1.
  const opacity =
    presentationDirection === "exiting"
      ? split <= 0
        ? 0
        : interpolate(p, [0, split], [1, 0], { extrapolateRight: "clamp" })
      : split >= 1
        ? p >= 1
          ? 1
          : 0
        : interpolate(p, [split, 1], [0, 1], { extrapolateLeft: "clamp" })
  return (
    <AbsoluteFill style={{ background: passedProps.color }}>
      <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  )
}

export function fadeThrough(
  color = "#ffffff",
  split = 0.5,
): TransitionPresentation<FadeThroughProps> {
  return { component: FadeThroughPresentation, props: { color, split } }
}
