import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion"
import { EllipsisVertical, Folder, Languages } from "lucide-react"
import { BrowserWindow } from "../../components/BrowserWindow"
import { Camera } from "../../components/Camera"
import { Caption } from "../../components/Caption"
import { Cursor, type CursorKind } from "../../components/Cursor"
import { Desktop } from "../../components/Desktop"
import { GoogleIcon, SparkleIcon } from "../../components/icons"
import { ArticlePage } from "../../components/mock/ArticlePage"
import { GoogleSerp } from "../../components/mock/GoogleSerp"
import { PopupWindow } from "../../components/PopupWindow"
import { Selectable } from "../../components/Selectable"
import {
  SelectionMenu,
  type MenuItemSpec,
} from "../../components/SelectionMenu"
import { Tooltip } from "../../components/Tooltip"
import { pointIn, unionRect, zoomToFit, type Rect } from "../../lib/geometry"
import { MeasureRoot, useAnchor } from "../../lib/measure"
import {
  easeOut,
  progress,
  sec,
  timeline,
  track,
  trackPoint,
  type Point,
} from "../../lib/timeline"
import { FPS } from "../../config"
import { useLocale } from "../../i18n/locale"
import { content, copy } from "./content"

/*
 * Demo: select a phrase on an article, click "Google" in the Selection
 * Command menu, and see the results in a popup window.
 */

export const demoTimeline = timeline([
  ["intro", sec(0.5, FPS)],
  ["moveToText", sec(0.8, FPS)],
  ["_press", sec(0.15, FPS)],
  ["drag", sec(0.9, FPS)],
  // The extension shows the menu after a 250ms delay by default.
  ["menuDelay", sec(0.25, FPS)],
  ["menuIn", sec(0.2, FPS)],
  ["_lookAtMenu", sec(0.3, FPS)],
  ["moveToItem", sec(0.6, FPS)],
  ["hover", sec(0.6, FPS)],
  ["click", sec(0.15, FPS)],
  ["popupIn", sec(0.35, FPS)],
  ["load", sec(0.5, FPS)],
  ["results", sec(1.0, FPS)],
  ["scroll", sec(1.3, FPS)],
  ["hold", sec(1.0, FPS)],
])

const t = demoTimeline

const MENU_ITEMS: MenuItemSpec[] = [
  { id: "google", icon: <GoogleIcon size={16} /> },
  { id: "gemini", icon: <SparkleIcon size={16} /> },
  { id: "translate", icon: <Languages size={16} color="#475569" /> },
  {
    id: "work",
    icon: <Folder size={15} color="#475569" />,
    label: "Work",
  },
  { id: "more", icon: <EllipsisVertical size={16} color="#475569" /> },
]

const SCREEN_MARGIN = 28
const POPUP_SIZE = { width: 560, height: 620 }

type Props = {
  showCaptions?: boolean
}

export function GoogleSearchDemo(props: Props) {
  return (
    <Desktop>
      <MeasureRoot>
        <DemoContent {...props} />
      </MeasureRoot>
    </Desktop>
  )
}

function DemoContent({ showCaptions = true }: Props) {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()

  // Layout measured from the rendered DOM (see lib/measure.tsx).
  const [selectionRef, selectionRect] = useAnchor<HTMLSpanElement>()
  const [menuRef, menuRect] = useAnchor<HTMLDivElement>()
  const [googleItemRef, googleItemRect] = useAnchor<HTMLDivElement>()

  // ---- Selection ---------------------------------------------------------
  const selectProgress = progress(frame, t.drag.start, t.drag.duration)

  // ---- Menu ----------------------------------------------------------------
  // The menu opens above the selection, starting where the mouse was released.
  const mouseUp = pointIn(selectionRect, 1, 0.55)
  const menuPos: Point = {
    x: mouseUp.x - 14,
    y: selectionRect.y - menuRect.height - 8,
  }
  const menuAppear = progress(frame, t.menuIn.start, t.menuIn.duration, easeOut)

  // ---- Popup window --------------------------------------------------------
  // The extension opens the popup at the right of the menu, kept on screen.
  const popupRect: Rect = {
    x: Math.min(
      menuPos.x + menuRect.width + 10,
      width - POPUP_SIZE.width - SCREEN_MARGIN - 12,
    ),
    y: Math.min(
      Math.max(menuPos.y - 40, SCREEN_MARGIN + 40),
      height - POPUP_SIZE.height - SCREEN_MARGIN - 12,
    ),
    ...POPUP_SIZE,
  }
  const popupAppear = progress(
    frame,
    t.popupIn.start,
    t.popupIn.duration,
    easeOut,
  )
  const loading = progress(frame, t.load.start, t.load.duration)
  const reveal = progress(frame, t.results.start, t.results.duration)
  const scroll = track(frame, [
    { frame: t.scroll.start, value: 0 },
    { frame: t.scroll.end, value: 230 },
  ])

  // ---- Cursor --------------------------------------------------------------
  const selStart = pointIn(selectionRect, 0, 0.55)
  const googleItem = pointIn(googleItemRect, 0.55, 0.6)
  const inPopup = pointIn(popupRect, 0.55, 0.62)
  const cursorPos = trackPoint(frame, [
    { frame: 0, value: { x: selStart.x + 240, y: selStart.y + 170 } },
    { frame: t.intro.end, value: { x: selStart.x + 240, y: selStart.y + 170 } },
    { frame: t.moveToText.end, value: selStart },
    { frame: t.drag.start, value: selStart },
    { frame: t.drag.end, value: mouseUp },
    { frame: t.moveToItem.start, value: mouseUp },
    { frame: t.moveToItem.end, value: googleItem },
    { frame: t.popupIn.end, value: googleItem },
    { frame: t.results.start + 10, value: inPopup },
  ])
  const cursorKind: CursorKind =
    frame >= t.moveToText.start + t.moveToText.duration * 0.6 &&
    frame < t.menuIn.start
      ? "text"
      : "arrow"
  const clicks = [t.drag.start, t.click.start]

  const hovering = frame >= t.moveToItem.end - 4 && frame < t.popupIn.end
  const tooltipOpacity =
    progress(frame, t.hover.start + 6, 6) *
    (1 - progress(frame, t.click.start, 4))

  // ---- Camera --------------------------------------------------------------
  const base = width / 1920
  const closeZoom = 2.1 * Math.max(base, 0.85)
  const selectionFocus = pointIn(selectionRect, 0.5, 0.2)
  const menuFocus = pointIn(unionRect(selectionRect, menuRect), 0.6, 0.5)
  // Frame the selection and the upper part of the popup (the results), and
  // leave the bottom of the popup out so the text stays readable.
  const overview = unionRect(selectionRect, menuRect, {
    ...popupRect,
    height: popupRect.height * 0.8,
  })
  const overviewZoom = Math.min(zoomToFit(overview, width, height, 50), 1.9)
  const overviewFocus = pointIn(overview, 0.5, 0.55)

  const zoom = track(frame, [
    { frame: 0, value: closeZoom },
    { frame: t.menuIn.end, value: closeZoom * 1.04 },
    { frame: t.click.end, value: closeZoom * 1.1 },
    { frame: t.load.end, value: overviewZoom },
    { frame: t.hold.end, value: overviewZoom * 1.03 },
  ])
  const focus = trackPoint(frame, [
    { frame: 0, value: selectionFocus },
    { frame: t.drag.end, value: selectionFocus },
    { frame: t.moveToItem.end, value: menuFocus },
    { frame: t.click.end, value: menuFocus },
    { frame: t.load.end, value: overviewFocus },
  ])

  const p = content.page
  const captions = copy[useLocale()].captions

  return (
    <AbsoluteFill>
      <Camera focus={focus} zoom={zoom}>
        <BrowserWindow
          url={p.url}
          tabTitle={p.tabTitle}
          favicon={
            <span
              style={{
                width: 16,
                height: 16,
                borderRadius: 4,
                background: "#0e7490",
              }}
            />
          }
          style={{
            left: SCREEN_MARGIN,
            top: SCREEN_MARGIN,
            right: SCREEN_MARGIN,
            bottom: SCREEN_MARGIN,
          }}
        >
          <ArticlePage
            site={p.site}
            category={p.category}
            title={p.title}
            byline={p.byline}
          >
            <p style={{ margin: "0 0 20px" }}>
              {p.before}
              <Selectable
                ref={selectionRef}
                text={p.selected}
                progress={selectProgress}
              />
              {p.after}
            </p>
            <p style={{ margin: 0 }}>{p.secondParagraph}</p>
          </ArticlePage>
        </BrowserWindow>

        <SelectionMenu
          ref={menuRef}
          items={MENU_ITEMS}
          appear={menuAppear}
          hoveredId={hovering ? "google" : null}
          itemRefs={{ google: googleItemRef }}
          style={{ left: menuPos.x, top: menuPos.y }}
        />
        <Tooltip
          text="Google"
          anchor={pointIn(googleItemRect, 0.5, -0.15)}
          opacity={tooltipOpacity}
        />

        <PopupWindow
          title={content.popupTitle}
          appear={popupAppear}
          loading={loading}
          style={{
            left: popupRect.x,
            top: popupRect.y,
            width: popupRect.width,
            height: popupRect.height,
          }}
        >
          <GoogleSerp
            query={p.selected}
            results={content.results}
            reveal={reveal}
            scroll={scroll}
          />
        </PopupWindow>

        <Cursor
          position={cursorPos}
          kind={cursorKind}
          frame={frame}
          clicks={clicks}
        />
      </Camera>

      {showCaptions && (
        <>
          <Caption
            text={captions.select}
            from={t.moveToText.start}
            to={t.menuIn.end}
          />
          <Caption
            text={captions.click}
            from={t.menuIn.end}
            to={t.popupIn.end}
          />
          <Caption text={captions.result} from={t.load.start} to={t.hold.end} />
        </>
      )}
    </AbsoluteFill>
  )
}
