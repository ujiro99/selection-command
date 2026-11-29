import { Fragment } from "react"
import {
  AbsoluteFill,
  Freeze,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  type CalculateMetadataFunction,
} from "remotion"
import { TransitionSeries, linearTiming } from "@remotion/transitions"
import { fade } from "@remotion/transitions/fade"
import { ChapterTitle } from "../../components/ChapterTitle"
import { EndCard } from "../../components/EndCard"
import {
  resolveEditSpec,
  type ResolvedClip,
  type ResolvedItem,
  type ResolvedTransition,
} from "../../edit-spec/resolve"
import type { EditSpec } from "../../edit-spec/schema"
import { fadeThrough } from "../../lib/transitions"

/*
 * Renders an EditSpec passed as props. Edit the props in the Studio's Props
 * panel, or render with `yarn render Edit out/x.mp4 --props=specs/x.json`.
 *
 * Supported for now: titleCard, clip (src, in, out, holdEnd), endCard and
 * transitions. camera / speed / clicks are accepted but not rendered.
 */

export const calculateEditMetadata: CalculateMetadataFunction<EditSpec> = ({
  props,
}) => {
  const edit = resolveEditSpec(props)
  for (const w of edit.warnings) console.warn(`[Edit] ${w}`)
  return {
    durationInFrames: edit.durationInFrames,
    fps: edit.fps,
    width: edit.width,
    height: edit.height,
  }
}

export function EditVideo(spec: EditSpec) {
  const edit = resolveEditSpec(spec)
  return (
    <AbsoluteFill style={{ background: edit.background }}>
      <TransitionSeries>
        {edit.items.map((item, i) => (
          <Fragment key={i}>
            {i > 0 && transition(item.enter)}
            <TransitionSeries.Sequence
              name={sequenceName(item, i)}
              durationInFrames={item.frames}
            >
              <Item item={item} />
            </TransitionSeries.Sequence>
          </Fragment>
        ))}
      </TransitionSeries>
      <FadeIn frames={edit.fadeInFrames} color={edit.background} />
    </AbsoluteFill>
  )
}

/*
 * Called as a function, not as <Transition />: TransitionSeries only accepts
 * its own elements as direct children.
 */
function transition(t: ResolvedTransition) {
  const timing = linearTiming({ durationInFrames: t.frames })
  switch (t.type) {
    case "cut":
      return null
    case "crossfade":
      return (
        <TransitionSeries.Transition presentation={fade()} timing={timing} />
      )
    case "fadeThrough":
      return (
        <TransitionSeries.Transition
          presentation={fadeThrough(t.color, t.outFrames / t.frames)}
          timing={timing}
        />
      )
  }
}

function sequenceName(item: ResolvedItem, i: number): string {
  switch (item.type) {
    case "titleCard":
      return `${i}: ${item.index != null ? `${item.index}. ` : ""}${item.title}`
    case "clip":
      return `${i}: ${item.src}`
    case "endCard":
      return `${i}: End`
  }
}

function Item({ item }: { item: ResolvedItem }) {
  switch (item.type) {
    case "titleCard":
      return (
        <ChapterTitle
          index={item.index}
          title={item.title}
          subtitle={item.subtitle}
        />
      )
    case "endCard":
      return <EndCard tagline={item.tagline} />
    case "clip":
      return <Clip clip={item} />
  }
}

function Clip({ clip }: { clip: ResolvedClip }) {
  const video = (
    <OffthreadVideo
      src={staticFile(clip.src)}
      trimBefore={clip.trimBefore}
      // Screen recordings: keep system sounds out of the video.
      muted
      style={{ width: "100%", height: "100%", objectFit: "contain" }}
    />
  )
  return (
    <AbsoluteFill>
      <Sequence name="Play" durationInFrames={clip.playFrames}>
        {video}
      </Sequence>
      {clip.holdFrames > 0 && (
        <Sequence
          name="Hold"
          from={clip.playFrames}
          durationInFrames={clip.holdFrames}
        >
          <Freeze frame={clip.playFrames - 1}>{video}</Freeze>
        </Sequence>
      )}
    </AbsoluteFill>
  )
}

/** Fade-in of the first item from the background color. */
function FadeIn({ frames, color }: { frames: number; color: string }) {
  const frame = useCurrentFrame()
  if (frames <= 0 || frame >= frames) return null
  const opacity = interpolate(frame, [0, frames], [1, 0])
  return <AbsoluteFill style={{ background: color, opacity }} />
}
