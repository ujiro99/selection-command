import { OPEN_MODE } from "@/const"
import { Popup } from "./popup"
import { Window } from "./window"
import { Tab } from "./tab"
import { BackgroundTab } from "./backgroundTab"
import { SidePanel } from "./sidePanel"
import { Api } from "./api"
import { SelectedLinkPopup } from "./selectedLinkPopup"
import { Copy } from "./copy"
import { PageAction } from "./pageAction"
import { AiPrompt } from "./aiPrompt"
import { Option } from "./option"
import { GetStyles as GetTextStyles } from "./getStyles"
import { AddPageRule } from "./addPageRule"
import { HoverCard } from "./hoverCard"
import { VisualSearch } from "./visualSearch"
import { executeAction } from "./executor"
import type { RunCommandParams } from "@/types"

export const actions = {
  [OPEN_MODE.POPUP]: Popup,
  [OPEN_MODE.WINDOW]: Window,
  [OPEN_MODE.TAB]: Tab,
  [OPEN_MODE.BACKGROUND_TAB]: BackgroundTab,
  [OPEN_MODE.SIDE_PANEL]: SidePanel,
  [OPEN_MODE.API]: Api,
  [OPEN_MODE.LINK_POPUP]: SelectedLinkPopup,
  [OPEN_MODE.COPY]: Copy,
  [OPEN_MODE.PAGE_ACTION]: PageAction,
  [OPEN_MODE.AI_PROMPT]: AiPrompt,
  [OPEN_MODE.GET_TEXT_STYLES]: GetTextStyles,
  [OPEN_MODE.OPTION]: Option,
  [OPEN_MODE.ADD_PAGE_RULE]: AddPageRule,
  [OPEN_MODE.HOVER_CARD]: HoverCard,
  [OPEN_MODE.VISUAL_SEARCH]: VisualSearch,
}

export async function execute({
  command,
  position,
  selectionText,
  target,
  useSecondary = false,
  selectionFromClipboard = false,
  captureId,
  changeState,
  trigger,
}: RunCommandParams) {
  return executeAction({
    command,
    position,
    selectionText,
    target,
    useSecondary,
    selectionFromClipboard,
    captureId,
    changeState,
    trigger,
    // This module only ever runs in the content script's page context, so
    // location.href here correctly reflects the visited page.
    pageUrl: location.href,
    actions,
  })
}
