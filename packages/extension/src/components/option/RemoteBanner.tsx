import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"
import {
  useFloating,
  autoUpdate,
  shift,
  limitShift,
  type Middleware,
} from "@floating-ui/react-dom"
import { cn } from "@/lib/utils"
import { SCREEN } from "@/const"
import { getUILanguage } from "@/services/i18n"
import { useThemeContext } from "@/hooks/useTheme"
import {
  ANALYTICS_EVENTS,
  sendEvent,
  type AnalyticsEventName,
} from "@/services/analytics"
import {
  getCachedBanners,
  loadBanners,
  dismissBanner,
  type ResolvedBanner,
} from "@/services/banner"
import { UTM_SOURCE, UTM_MEDIUM, withUtmParams } from "@shared"

/**
 * Banners delivered from the pages site (#656), e.g. to announce a Product
 * Hunt launch. Each banner floats next to the element its `anchor` selector
 * points to.
 * The banners of the last visit are shown at once, then updated from the
 * pages site.
 */
export function RemoteBanner() {
  const [cachedBanners] = useState(() => getCachedBanners(getUILanguage()))
  const [banners, setBanners] = useState<ResolvedBanner[]>(cachedBanners)

  useEffect(() => {
    let canceled = false
    loadBanners(getUILanguage())
      .then((list) => {
        if (!canceled) setBanners(list)
      })
      .catch((error) => console.warn("Failed to load banners:", error))
    return () => {
      canceled = true
    }
  }, [])

  const handleDismiss = (id: string) => {
    setBanners((list) => list.filter((b) => b.id !== id))
    dismissBanner(id)
    trackBanner(ANALYTICS_EVENTS.BANNER_DISMISS, id)
  }

  return (
    <>
      {banners.map((banner) => (
        <AnchoredBanner
          key={banner.id}
          banner={banner}
          fromCache={cachedBanners.some((b) => b.id === banner.id)}
          onDismiss={handleDismiss}
        />
      ))}
    </>
  )
}

/** Send a banner event; the banner id is the event label. */
const trackBanner = (event: AnalyticsEventName, id: string) =>
  sendEvent(event, { event_label: id }, SCREEN.OPTION)

/**
 * Find the element matching `selector`, waiting for it to appear: the
 * settings form renders its sections only after the settings are loaded.
 */
function useAnchorElement(selector: string): Element | null {
  const [elm, setElm] = useState<Element | null>(null)

  // Layout effect: a cached banner must be in place before the first paint.
  useLayoutEffect(() => {
    const find = () => {
      try {
        return document.querySelector(selector)
      } catch {
        // An invalid selector in the config: show nothing.
        return null
      }
    }
    let current = find()
    setElm(current)
    // Keep watching, so the banner follows the anchor if it is re-rendered.
    // Query again only while there is no anchor in the document: autoUpdate
    // already follows a connected anchor's layout.
    const observer = new MutationObserver(() => {
      if (current?.isConnected) return
      current = find()
      setElm(current)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [selector])

  return elm
}

/**
 * Lay the floating element over the reference, top-left corners aligned.
 * Unlike a side placement plus an offset of the banner's height, this does
 * not depend on the image size, so the banner does not move once it loads.
 */
export const cover: Middleware = {
  name: "cover",
  fn: ({ rects }) => ({ x: rects.reference.x, y: rects.reference.y }),
}

/** Shift the floating element by a fixed x/y amount after placement. */
const shiftBy = (x: number, y: number): Middleware => ({
  name: "shiftBy",
  fn: (state) => ({ x: state.x + x, y: state.y + y }),
})

/**
 * The closest element, from `elm` up, that is sticky or fixed, i.e. stays in
 * place while the page scrolls.
 */
const findFixedContext = (elm: Element | null): Element | null => {
  for (let e = elm; e; e = e.parentElement) {
    const { position } = window.getComputedStyle(e)
    if (position === "sticky" || position === "fixed") return e
  }
  return null
}

/** How long a covered anchor stays hidden while the image is loading. */
const ANCHOR_HIDE_TIMEOUT_MS = 1000

/**
 * Hide the anchor while `hidden` is true, so that it does not flash before
 * the banner covering it. Gives up after a while, e.g. on a slow network.
 */
function useHiddenAnchor(anchor: Element | null, hidden: boolean) {
  useLayoutEffect(() => {
    if (!hidden || !(anchor instanceof HTMLElement)) return
    const show = () => anchor.style.removeProperty("visibility")
    anchor.style.visibility = "hidden"
    const timer = setTimeout(show, ANCHOR_HIDE_TIMEOUT_MS)
    return () => {
      clearTimeout(timer)
      show()
    }
  }, [anchor, hidden])
}

type AnchoredBannerProps = {
  banner: ResolvedBanner
  /** Whether the banner was known at the first paint. */
  fromCache: boolean
  onDismiss: (id: string) => void
}

function AnchoredBanner({ banner, fromCache, onDismiss }: AnchoredBannerProps) {
  const isDark = useThemeContext() === "dark"
  const anchor = useAnchorElement(banner.anchor)
  const hasSentImpressionRef = useRef(false)
  const [imageState, setImageState] = useState<"loading" | "loaded" | "error">(
    "loading",
  )
  // Only for a cached banner: hiding an anchor that is already on the screen
  // would add a flicker instead of removing one.
  useHiddenAnchor(
    anchor,
    fromCache && banner.placement === "cover" && imageState === "loading",
  )
  // An anchor that stays in place while the page scrolls (e.g. #hubBanner in
  // the sticky right column) needs a fixed banner: an absolute one scrolls
  // with the page and only snaps back once autoUpdate recomputes, so it
  // jitters while scrolling.
  const fixedContext = useMemo(() => findFixedContext(anchor), [anchor])
  const strategy = fixedContext ? "fixed" : "absolute"
  const { refs, floatingStyles } = useFloating({
    // "cover" is not a floating-ui placement: any side works as the base,
    // since the cover middleware overrides the position.
    placement: banner.placement === "cover" ? "bottom-start" : banner.placement,
    strategy,
    // Keep the banner inside the window: on a narrow window the anchor may
    // sit too close to the edge for the banner's width. limitShift() keeps
    // it next to the anchor, so that a "left"/"right" banner scrolls away
    // with its anchor instead of sticking to the window edge.
    middleware: [
      ...(banner.placement === "cover" ? [cover] : []),
      shiftBy(banner.offset.x, banner.offset.y),
      shift({ padding: 8, limiter: limitShift() }),
    ],
    elements: { reference: anchor },
    // Check the anchor on every frame: the default observers notice a layout
    // shift too late, so the banner would trail behind its anchor.
    whileElementsMounted: (reference, floating, update) =>
      autoUpdate(reference, floating, update, { animationFrame: true }),
  })

  if (!anchor) return null

  const href = withUtmParams(banner.url, {
    source: UTM_SOURCE.OPTION_PAGE,
    medium: UTM_MEDIUM.BANNER,
    campaign: banner.id,
  })
  const src = isDark && banner.imageDark ? banner.imageDark : banner.image

  // Count an impression only once the image is actually shown.
  const handleLoad = () => {
    setImageState("loaded")
    if (hasSentImpressionRef.current) return
    hasSentImpressionRef.current = true
    trackBanner(ANALYTICS_EVENTS.BANNER_IMPRESSION, banner.id)
  }

  const handleClick = () => {
    trackBanner(ANALYTICS_EVENTS.BANNER_CLICK, banner.id)
  }

  return createPortal(
    <div
      ref={refs.setFloating}
      style={{
        ...floatingStyles,
        width: banner.width,
        // Do not show an empty box with a close button.
        visibility: imageState === "loaded" ? "visible" : "hidden",
      }}
      // Below the preview menu (z-10 in Popup.tsx) and its dropdowns.
      className="z-5"
      data-banner-id={banner.id}
    >
      {/* Lift the link and the close button together. This is a separate
          element because floating-ui positions the outer one by transform. */}
      <div
        className={cn(
          "relative rounded-lg shadow-lg transition",
          "hover:shadow-xl hover:-translate-y-0.5",
          "dark:shadow-gray-500/10",
        )}
      >
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleClick}
          className="block rounded-lg overflow-hidden"
        >
          <img
            src={src}
            alt={banner.alt}
            className="block w-full h-auto"
            onLoad={handleLoad}
            onError={() => setImageState("error")}
          />
        </a>
        {banner.dismissible && (
          <button
            type="button"
            aria-label="Close banner"
            onClick={() => onDismiss(banner.id)}
            className={cn(
              "absolute top-1.5 right-1.5 p-1 rounded-full cursor-pointer transition-colors",
              "bg-white/80 text-gray-600 hover:bg-gray-200 hover:text-gray-900",
              "dark:bg-gray-900/80 dark:text-gray-300 dark:hover:bg-gray-700 dark:hover:text-white",
              "focus:outline-2 focus:outline-blue-500 focus:outline-offset-2",
            )}
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>,
    // A sticky or fixed element has its own stacking context: the banner must
    // be in the same one to sit between the anchor and the preview menu.
    fixedContext ?? document.body,
  )
}
