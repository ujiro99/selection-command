import type {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions"
import { AbsoluteFill, interpolate } from "remotion"

type FadeThroughProps = { color: string }

/**
 * The outgoing scene fades out to `color` during the first half, then the
 * incoming scene fades in. Unlike a crossfade, two scenes never overlap.
 */
function FadeThroughPresentation({
  children,
  presentationDirection,
  presentationProgress,
  passedProps,
}: TransitionPresentationComponentProps<FadeThroughProps>) {
  const opacity =
    presentationDirection === "exiting"
      ? interpolate(presentationProgress, [0, 0.5], [1, 0], {
          extrapolateRight: "clamp",
        })
      : interpolate(presentationProgress, [0.5, 1], [0, 1], {
          extrapolateLeft: "clamp",
        })
  return (
    <AbsoluteFill style={{ background: passedProps.color }}>
      <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  )
}

export function fadeThrough(
  color = "#ffffff",
): TransitionPresentation<FadeThroughProps> {
  return { component: FadeThroughPresentation, props: { color } }
}
