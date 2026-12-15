import { z } from "zod"
import {
  ALIGN,
  SIDE,
  INHERIT,
  POPUP_ENABLED,
  LINK_COMMAND_ENABLED,
  STYLE,
  STARTUP_METHOD,
  LINK_COMMAND_STARTUP_METHOD,
  DRAG_OPEN_MODE,
} from "@/const"

const placement = z.object({
  side: z.nativeEnum(SIDE),
  align: z.nativeEnum(ALIGN),
  sideOffset: z.number().min(0).max(100),
  alignOffset: z.number().min(-100).max(100),
})

// Validate the migrated snapshot without stripping optional settings.
export const backupSettingsSchema = z.object({
  startupMethod: z.object({ method: z.nativeEnum(STARTUP_METHOD) }),
  popupPlacement: placement,
  linkCommand: z.object({
    startupMethod: z.object({
      method: z.nativeEnum(LINK_COMMAND_STARTUP_METHOD),
    }),
    enabled: z.enum([
      LINK_COMMAND_ENABLED.ENABLE,
      LINK_COMMAND_ENABLED.DISABLE,
    ]),
    openMode: z.nativeEnum(DRAG_OPEN_MODE),
    showIndicator: z.boolean(),
    sidePanelAutoHide: z.boolean(),
  }),
  pageRules: z.array(
    z.object({
      urlPattern: z.string(),
      popupEnabled: z.nativeEnum(POPUP_ENABLED),
      popupPlacement: z.union([z.literal(INHERIT), placement]),
      linkCommandEnabled: z.nativeEnum(LINK_COMMAND_ENABLED),
    }),
  ),
  style: z.nativeEnum(STYLE),
  userStyles: z.array(
    z.object({ name: z.string(), value: z.union([z.number(), z.string()]) }),
  ),
  shortcuts: z.object({
    shortcuts: z.array(z.object({ id: z.string(), commandId: z.string() })),
  }),
  windowOption: z.object({ sidePanelAutoHide: z.boolean() }),
})
