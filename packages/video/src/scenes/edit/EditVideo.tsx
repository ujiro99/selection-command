import { Fragment, type CSSProperties } from "react"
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
import { Caption } from "../../components/Caption"
import { ChapterTitle } from "../../components/ChapterTitle"
import { EndCard } from "../../components/EndCard"
import { cameraViewAt, viewLayout, type Size } from "../../edit-spec/camera"
import {
  resolveEditSpec,
  type ResolvedClip,
  type ResolvedEdit,
  type ResolvedItem,
  type ResolvedTransition,
} from "../../edit-spec/resolve"
import type { EditSpec } from "../../edit-spec/schema"
import { loadLocaleFonts } from "../../i18n/fonts"
import { LocaleProvider } from "../../i18n/locale"
import { fadeThrough } from "../../lib/transitions"
import { getRecordingSizes } from "./recordingSize"

/*
 * Renders an EditSpec passed as props. Edit the props in the Studio's Props
 * panel, or render with `yarn render Edit out/x.mp4 --props=specs/x.json`.
 *
 * Not rendered: `scene` items (error) and `clicks` (left to the screen
 * recorder's own click highlight).
 */

/** EditSpec plus data that calculateMetadata() reads from the files. */
type EditVideoProps = EditSpec & {
  /** Size of each recording, keyed by `src`. */
  recordingSizes?: Record<string, Size>
}

export const calculateEditMetadata: CalculateMetadataFunction<
  EditSpec
> = async ({ props }) => {
  const edit = resolveEditSpec(props)
  for (const w of edit.warnings) console.warn(`[Edit] ${w}`)
  const withSizes: EditVideoProps = {
    ...props,
    recordingSizes: await getRecordingSizes(
      edit.items.flatMap((item) => (item.type === "clip" ? [item.src] : [])),
    ),
  }
  return {
    durationInFrames: edit.durationInFrames,
    fps: edit.fps,
    width: edit.width,
    height: edit.height,
    props: withSizes,
  }
}

export function EditVideo({ recordingSizes, ...spec }: EditVideoProps) {
  const edit = resolveEditSpec(spec)
  const output = { width: edit.width, height: edit.height }
  // The texts come from props, so the CJK font chunks are chosen here.
  loadLocaleFonts({ [edit.locale]: textsOf(edit) })
  return (
    <LocaleProvider locale={edit.locale}>
      <AbsoluteFill style={{ background: edit.background }}>
        <TransitionSeries>
          {edit.items.map((item, i) => (
            <Fragment key={i}>
              {i > 0 && transition(item.enter)}
              <TransitionSeries.Sequence
                name={sequenceName(item, i)}
                durationInFrames={item.frames}
              >
                <Item
                  item={item}
                  output={output}
                  showCaptions={edit.showCaptions}
                  // The first item enters by the fade-in, not by a transition.
                  enterFrames={i === 0 ? edit.fadeInFrames : item.enter.frames}
                  // Without the size (e.g. no calculateMetadata), assume the
                  // recording has the output's size.
                  recording={
                    item.type === "clip"
                      ? (recordingSizes?.[item.src] ?? output)
                      : output
                  }
                />
              </TransitionSeries.Sequence>
            </Fragment>
          ))}
        </TransitionSeries>
        <FadeIn frames={edit.fadeInFrames} color={edit.background} />
      </AbsoluteFill>
    </LocaleProvider>
  )
}

/** Every text shown by the items, joined (for choosing font chunks). */
function textsOf(edit: ResolvedEdit): string {
  return edit.items
    .flatMap((item) => {
      switch (item.type) {
        case "titleCard":
          return [item.title, item.subtitle ?? ""]
        case "endCard":
          return [item.tagline ?? ""]
        case "clip":
          return edit.showCaptions ? item.captions.map((c) => c.text) : []
      }
    })
    .join("")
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

function Item({
  item,
  recording,
  output,
  showCaptions,
  enterFrames,
}: {
  item: ResolvedItem
  recording: Size
  output: Size
  showCaptions: boolean
  /** Frames until the item is fully shown (its entering transition). */
  enterFrames: number
}) {
  switch (item.type) {
    case "titleCard":
      return (
        <ChapterTitle
          index={item.index}
          title={item.title}
          subtitle={item.subtitle}
          enterFrames={enterFrames}
        />
      )
    case "endCard":
      return <EndCard tagline={item.tagline} enterFrames={enterFrames} />
    case "clip":
      return (
        <Clip
          clip={item}
          recording={recording}
          output={output}
          showCaptions={showCaptions}
        />
      )
  }
}

function Clip({
  clip,
  recording,
  output,
  showCaptions,
}: {
  clip: ResolvedClip
  recording: Size
  output: Size
  showCaptions: boolean
}) {
  const frame = useCurrentFrame()
  const view = cameraViewAt(clip.camera, frame, recording, output)
  const layout = viewLayout(view, recording, output)
  const src = staticFile(clip.src)
  // Every video is muted: keep the system sounds of screen recordings out.
  const videoStyle = { width: "100%", height: "100%" }
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {/* The recording, moved and scaled by the camera. */}
      <div style={{ position: "absolute", ...layout }}>
        {clip.pieces.map((piece, i) => (
          <Sequence
            key={i}
            name={
              piece.rate === 0
                ? "Pause"
                : piece.rate === 1
                  ? "Play"
                  : `Play x${piece.rate}`
            }
            from={piece.outStart}
            durationInFrames={piece.outFrames}
          >
            {piece.rate === 0 ? (
              // A pause at `out` would start one frame past the clip (and
              // maybe past the recording's end): hold the last frame instead.
              <StillFrame
                src={src}
                frame={Math.min(piece.srcStart, clip.holdSrcFrame)}
                style={videoStyle}
              />
            ) : (
              <OffthreadVideo
                src={src}
                trimBefore={piece.srcStart}
                playbackRate={piece.rate}
                muted
                style={videoStyle}
              />
            )}
          </Sequence>
        ))}
        {clip.holdFrames > 0 && (
          <Sequence
            name="Hold"
            from={clip.playFrames}
            durationInFrames={clip.holdFrames}
          >
            <StillFrame
              src={src}
              frame={clip.holdSrcFrame}
              style={videoStyle}
            />
          </Sequence>
        )}
      </div>
      {/* Captions stay in place while the camera moves. */}
      {showCaptions &&
        clip.captions.map((caption, i) => (
          <Caption
            key={i}
            text={caption.text}
            from={caption.from}
            to={caption.to}
          />
        ))}
    </AbsoluteFill>
  )
}

/**
 * One frame of a recording (frames at the output fps), held while the
 * parent sequence lasts.
 *
 * The frame is chosen with `trimBefore` and frozen at the video's first
 * frame: <Freeze frame={n}> alone counts `n` from an outer sequence, so it
 * showed another moment of the recording inside the nested sequences here.
 */
function StillFrame({
  src,
  frame,
  style,
}: {
  src: string
  frame: number
  style: CSSProperties
}) {
  return (
    <Freeze frame={0}>
      <OffthreadVideo src={src} trimBefore={frame} muted style={style} />
    </Freeze>
  )
}

/** Fade-in of the first item from the background color. */
function FadeIn({ frames, color }: { frames: number; color: string }) {
  const frame = useCurrentFrame()
  if (frames <= 0 || frame >= frames) return null
  const opacity = interpolate(frame, [0, frames], [1, 0])
  return <AbsoluteFill style={{ background: color, opacity }} />
}
