import { Sparkle, X } from "lucide-react"
import type { CSSProperties } from "react"

import {
  Accent,
  Browser,
  Canvas,
  CopyBlock,
  Cursor,
  Fit,
  Lines,
  Headline,
  POPUP_MENU,
  Scene,
  SCREENSHOTS,
  Screenshot,
  Selected,
  Sub,
  storeCss,
} from "../_components/parts"
import { PALETTE } from "../_components/palette"
import type { SlideProps } from "../_components/i18n"
import s from "./slides.module.css"

// Positions in the scene are from the bottom of the copy
const BROWSER_TOP = 47
const BROWSER_LEFT = 80
// The side panel takes the right part of the browser window
const PANEL_LEFT = 680

const MENU_SCALE = 0.8
const MENU_TOP = BROWSER_TOP + 328
const MENU_LEFT = 116
// The ChatGPT icon, next to Google in the popup menu screenshot
const AI_ICON = { x: 148, y: 50 }
const CURSOR_TOP = MENU_TOP + AI_ICON.y * MENU_SCALE + 6
const CURSOR_LEFT = MENU_LEFT + AI_ICON.x * MENU_SCALE + 8

// ChatGPT icon in the settings screenshot
const CHATGPT_ICON = { x: 700, y: 558, width: 56, height: 56 }

// Japanese is set with proportional metrics (palt), then tracked by size:
// tight for the headline, slightly open for the smaller sub copy
const JA_HEADLINE: CSSProperties = {
  fontFeatureSettings: '"palt"',
  letterSpacing: "-0.01em",
}
const JA_SUB: CSSProperties = {
  fontFeatureSettings: '"palt"',
  letterSpacing: "0.03em",
  lineHeight: 1.6,
}

/**
 * Japanese copy with optical corrections: "AI" is enlarged and thickened to
 * match the kana around it, and commas get back some of the space palt trims.
 */
function JaText({ text }: { text: string }): JSX.Element {
  return (
    <>
      {text.split(/(AI|、)/).map((part, i) => {
        if (part === "AI") {
          return (
            <span key={i} className={s.jaLatin}>
              {part}
            </span>
          )
        }
        if (part === "、") {
          return (
            <span key={i} className={s.jaComma}>
              {part}
            </span>
          )
        }
        return part
      })}
    </>
  )
}

/**
 * 3 AI prompt: one click on the selected text runs a saved prompt, and the
 * answer opens in the side panel next to the page.
 */
export function AiResultSlide({ t, lang }: SlideProps): JSX.Element {
  const c = t.ai
  const isJa = lang === "ja"
  return (
    <Canvas lang={lang} background={PALETTE.paper}>
      <CopyBlock
        style={{
          position: "relative",
          gap: isJa ? 14 : 8,
          padding: "50px 80px 0",
        }}
      >
        <Headline
          size={56}
          maxWidth={1120}
          style={isJa ? JA_HEADLINE : undefined}
        >
          {isJa ? <JaText text={c.headline} /> : c.headline}
          <Accent>{isJa ? <JaText text={c.accent} /> : c.accent}</Accent>
        </Headline>
        <Sub
          color={PALETTE.inkSoft}
          maxWidth={1120}
          style={isJa ? JA_SUB : undefined}
        >
          {c.sub.split("\n").map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {isJa ? <JaText text={line} /> : line}
            </span>
          ))}
        </Sub>
      </CopyBlock>

      {/* Scene: browser, popup menu, arrow and cursor tilted together */}
      <Scene
        className={s.tilt}
        style={{ transformOrigin: `${BROWSER_LEFT}px ${BROWSER_TOP}px` }}
      >
        <Browser
          url="example.com / article"
          style={{
            top: BROWSER_TOP,
            left: BROWSER_LEFT,
            width: 1120,
            height: 640,
          }}
        >
          {/* The page: a selected paragraph */}
          <p
            className={`${s.pageTitle} ${s.aiPageText}`}
            style={{ top: isJa ? 90 : 92, left: 44, fontSize: isJa ? 31 : 28 }}
          >
            <Fit maxWidth={600}>{c.pageTitle}</Fit>
          </p>
          <p
            className={`${s.pageText} ${s.aiPageText}`}
            style={{
              top: 152,
              left: 40,
              // DM Sans runs smaller than the Latin of the Japanese font
              fontSize: isJa ? 28 : 25,
              lineHeight: isJa ? 1.74 : 1.95,
            }}
          >
            <Fit maxWidth={600}>
              <Selected>
                <Lines lines={c.paragraph} />
              </Selected>
            </Fit>
          </p>
          <div className={s.line} style={{ top: 460, left: 44, width: 560 }} />
          <div className={s.line} style={{ top: 492, left: 44, width: 480 }} />

          {/* The side panel with the AI answer */}
          <div className={s.sidePanel} style={{ left: PANEL_LEFT }}>
            <div className={s.sidePanelHeader}>
              <Screenshot
                shot={SCREENSHOTS.settings}
                crop={CHATGPT_ICON}
                scale={26 / CHATGPT_ICON.width}
                style={{ position: "static" }}
              />
              ChatGPT
              <X size={20} className={s.sidePanelClose} />
            </div>
            <div className={`${s.sideChat} ${s.aiChat}`}>
              <span className={s.promptTag}>
                <Sparkle size={16} strokeWidth={2.6} />
                {c.promptTag}
              </span>
              <div className={s.userBubble}>
                {c.request}
                <span className={s.quote}>{c.quote}</span>
              </div>
              <div className={s.answer}>
                <Sparkle size={24} strokeWidth={2.2} className={s.answerIcon} />
                <ul>
                  {c.answer.map((line, i) => (
                    <li key={i}>{isJa ? <JaText text={line} /> : line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </Browser>

        <Screenshot
          shot={SCREENSHOTS.popupMenu}
          crop={POPUP_MENU.crop}
          scale={MENU_SCALE}
          className={storeCss.shotShadow}
          style={{
            top: MENU_TOP,
            left: MENU_LEFT,
            borderRadius: POPUP_MENU.radius * MENU_SCALE,
          }}
        />

        {/* From the clicked command to the side panel */}
        <svg
          className={s.dragPath}
          style={{ top: BROWSER_TOP + 340, left: 270 }}
          width="480"
          height="150"
        >
          <path
            d="M10 110 C 160 160, 360 130, 470 30"
            fill="none"
            stroke={PALETTE.accent}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M444 34 L 471 29 L 468 56"
            fill="none"
            stroke={PALETTE.accent}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <Cursor scale={1.2} style={{ top: CURSOR_TOP, left: CURSOR_LEFT }} />
      </Scene>
    </Canvas>
  )
}
