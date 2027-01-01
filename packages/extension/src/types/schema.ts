import { z } from "zod"
import { HOVER_CARD_PROVIDER_IDS } from "@/services/hoverCard/providerIds"
import { VISUAL_SEARCH_PROVIDER_IDS } from "@/services/visualSearch/providerIds"
import {
  ALIGN,
  SIDE,
  OPEN_MODE,
  SPACE_ENCODING,
  COPY_OPTION,
  PAGE_ACTION_OPEN_MODE,
  PAGE_ACTION_EVENT,
  PAGE_ACTION_CONTROL,
  PAGE_ACTION_CONDITION_ACTION,
  PAGE_ACTION_CONDITION_TYPE,
  SelectorType,
  SHORTCUT_PLACEHOLDER,
  SHORTCUT_NO_SELECTION_BEHAVIOR,
  STYLE_VARIABLE,
  WINDOW_STATE,
  FOLDER_STYLE,
  COMMAND_SOURCE_TYPE,
  LINK_POPUP_ICON_URL,
  KEYBOARD,
  NO_MODIFIER_KEY,
} from "@/const"

import { t } from "@/services/i18n"
import { isEmpty, isReservedVariableName } from "@/lib/utils"
import { parseGeminiUrl } from "@/lib/url"
import { SEARCH_OPEN_MODE } from "@shared/constants/open-mode"
import { countHtmlAttachments } from "@/services/pageAction"

export const COMMAND_TITLE_MIN_LENGTH = 2
export const COMMAND_TITLE_MAX_LENGTH = 100

/**
 * Normalizes a command title: trims both ends and collapses every whitespace
 * run (including full-width spaces, tabs and newlines) into one ASCII space.
 * Must match the Hub's normalization so both sides store the same title.
 */
export const normalizeCommandTitle = (title: string): string =>
  title.trim().replace(/\s+/g, " ")

// Length is checked after normalization, and the normalized title is saved.
// Gemini returns URLs as markdown links; unwrap them before validating so a
// pasted Gemini answer is accepted while typing, not only after blur.
const searchUrlSchema = z.preprocess(
  (v) => (typeof v === "string" ? parseGeminiUrl(v) : v),
  z.string().url({ message: t("Option_zod_url") }),
)

const commandTitleSchema = z
  .string()
  .transform(normalizeCommandTitle)
  .pipe(
    z
      .string()
      .min(COMMAND_TITLE_MIN_LENGTH, {
        message: t("Option_zod_string_min", [String(COMMAND_TITLE_MIN_LENGTH)]),
      })
      .max(COMMAND_TITLE_MAX_LENGTH, {
        message: t("Option_zod_string_max", [String(COMMAND_TITLE_MAX_LENGTH)]),
      }),
  )

const commandSourceSchema = {
  sourceType: z.nativeEnum(COMMAND_SOURCE_TYPE).optional(),
  sourceId: z.string().optional(),
  excludeFromGlobalIconColor: z.boolean().optional(),
  showInContextMenu: z.boolean().optional(),
  // Hub content tracking; kept as-is so edits in the dialog do not drop them.
  contentUpdatedAt: z.string().optional(),
  contentHash: z.string().optional(),
}

/** The size of a window opened by a command. */
const windowSizeSchema = z.object({
  width: z.number().min(1),
  height: z.number().min(1),
})

const searchSchema = z.object({
  openMode: z.enum(SEARCH_OPEN_MODE),
  id: z.string(),
  title: commandTitleSchema,
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) }),
  searchUrl: searchUrlSchema,
  parentFolderId: z.string().optional(),
  openModeSecondary: z.enum(SEARCH_OPEN_MODE),
  spaceEncoding: z.nativeEnum(SPACE_ENCODING),
  ...commandSourceSchema,
  popupOption: windowSizeSchema.optional(),
  windowState: z.nativeEnum(WINDOW_STATE).optional(),
})

const apiSchema = z.object({
  openMode: z.literal(OPEN_MODE.API),
  id: z.string(),
  title: commandTitleSchema,
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) }),
  searchUrl: searchUrlSchema,
  parentFolderId: z.string().optional(),
  fetchOptions: z.string().optional(),
  ...commandSourceSchema,
  variables: z
    .array(
      z.object({
        name: z.string().min(1, { message: t("Option_zod_string_min", ["1"]) }),
        value: z
          .string()
          .min(1, { message: t("Option_zod_string_min", ["1"]) }),
      }),
    )
    .optional(),
})

const linkPopupSchema = z.object({
  openMode: z.enum([OPEN_MODE.LINK_POPUP]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema.default("Open Links"),
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) })
    .default(LINK_POPUP_ICON_URL),
  popupOption: windowSizeSchema,
  windowState: z.nativeEnum(WINDOW_STATE).optional(),
  linkPopupOption: z
    .object({
      openMode: z.enum(SEARCH_OPEN_MODE),
      openModeSecondary: z.enum(SEARCH_OPEN_MODE).optional(),
    })
    .optional(),
})

// Lucide "clipboard" (ISC, see public/third-party), modified like the other
// default icons below: a thinner stroke (1.75), and a translucent fill on the
// board, but not on its clip.
export const COPY_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath fill='%236b7280' fill-opacity='.08' stroke='none' d='M8 6h8V4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2z'/%3E%3Crect width='8' height='4' x='8' y='2' rx='1' ry='1'/%3E%3Cpath d='M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'/%3E%3C/svg%3E"

const copySchema = z.object({
  openMode: z.enum([OPEN_MODE.COPY]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema.default("Copy text"),
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) })
    .default(COPY_DEFAULT_ICON_URL),
  copyOption: z.nativeEnum(COPY_OPTION).default(COPY_OPTION.DEFAULT),
  showCopiedMessage: z.boolean().optional(),
})

// Lucide "paintbrush" (ISC, see public/third-party), modified like the hover
// card icons below: a thinner stroke (1.75, as the viewBox keeps its margin),
// and a translucent fill on the bristles so that it still reads when
// recolored through a mask.
// URL-encoded rather than base64 to stay within the 1000-character limit of
// iconUrl.
export const TEXT_STYLE_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath fill='%236b7280' fill-opacity='.08' stroke='none' d='M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15z'/%3E%3Cpath d='m14.622 17.897-10.68-2.913'/%3E%3Cpath d='M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z'/%3E%3Cpath d='M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15'/%3E%3C/svg%3E"

const textStyleSchema = z.object({
  openMode: z.enum([OPEN_MODE.GET_TEXT_STYLES]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema.default("Get Text Styles"),
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) })
    .default(TEXT_STYLE_DEFAULT_ICON_URL),
  // It runs as a hover card (#629) and keeps the sizes of its windows, as a
  // HOVER_CARD command does.
  popupOption: windowSizeSchema.optional(),
  pictureInPictureOption: windowSizeSchema.optional(),
})

// Hugeicons "chat-translate" (MIT, see public/third-party): a "文" glyph in a
// speech bubble, modified. The bubble is filled with a translucent gray so that
// it still reads when recolored through a mask. The viewBox is cropped to the
// bubble so the icon has no margin. URL-encoded rather than base64 to stay
// within the 1000-character limit of iconUrl.
export const HOVER_CARD_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1.2 1.2 21.6 21.6' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath fill='%236b7280' fill-opacity='.08' d='M2 10.5C2 9.7 2 9 2 8.2C2.1 5.9 2.2 4.7 3.1 3.7C4.1 2.7 5.3 2.7 7.8 2.6C9.1 2.5 10.5 2.5 12 2.5C13.5 2.5 14.9 2.5 16.2 2.6C18.7 2.7 19.9 2.7 20.9 3.7C21.8 4.7 21.9 5.9 22 8.2C22 9 22 9.7 22 10.5C22 11.3 22 12 22 12.8C21.9 15.1 21.8 16.3 20.9 17.3C19.9 18.3 18.7 18.3 16.2 18.4C15.5 18.4 14.8 18.5 14 18.5C13.2 18.5 12.9 18.5 12.5 18.6C12.2 18.8 11.9 19 11.4 19.5L9.2 21.3C9.1 21.4 8.9 21.5 8.7 21.5C8.3 21.5 8 21.2 8 20.8V18.4C7.9 18.4 7.8 18.4 7.8 18.4C5.3 18.3 4.1 18.3 3.1 17.3C2.2 16.3 2.1 15.1 2 12.8C2 12 2 11.3 2 10.5Z'/%3E%3Cpath d='M12 7.5V6M8 7.5H16M9 15C11.7 13.2 13.8 10.8 14.5 7.5M13.5 13.5C11.9 12.2 11 10.8 10.7 10'/%3E%3C/svg%3E"

// Hugeicons "exchange-dollar" (MIT, see public/third-party), modified in the
// same way as the icon above: a translucent fill, and no margin.
export const CURRENCY_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='1.2 1.2 21.6 21.6' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='10' fill='%236b7280' fill-opacity='.08' stroke='none'/%3E%3Cpath d='M15 8h-4a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9m3-10v12M6 8V7c0-1.414 0-2.121-.44-2.56C5.122 4 4.415 4 3 4H2m16 12v1c0 1.414 0 2.121.44 2.56c.439.44 1.146.44 2.56.44h1'/%3E%3Cpath d='M10 2.2q.97-.198 2-.2c5.523 0 10 4.477 10 10a9.97 9.97 0 0 1-2.859 7M14 21.8q-.97.198-2 .2C6.477 22 2 17.523 2 12a9.97 9.97 0 0 1 3-7.141'/%3E%3C/svg%3E"

// HOVER_CARD commands are not shared on the Hub (NEW_HUB_SHAREABLE_OPEN_MODES),
// so the Hub never imports them.
const hoverCardSchema = z.object({
  openMode: z.enum([OPEN_MODE.HOVER_CARD]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema.default("Translate"),
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) })
    .default(HOVER_CARD_DEFAULT_ICON_URL),
  hoverCardOption: z
    .object({
      provider: z.enum(HOVER_CARD_PROVIDER_IDS),
      targetLanguage: z.string().optional(),
      wordLookup: z.boolean().optional(),
      targetCurrency: z.string().optional(),
    })
    .default({ provider: "translate" }),
  // Size of the hover window and the kept window, saved when the user
  // resizes either.
  popupOption: windowSizeSchema.optional(),
  // Size of the content in Picture-in-Picture, saved when the user resizes
  // the PiP window.
  pictureInPictureOption: windowSizeSchema.optional(),
})

export const VISUAL_SEARCH_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3Cpath d='m16 16-1.9-1.9'/%3E%3C/svg%3E"

// VISUAL_SEARCH commands are not shared on the Hub (NEW_HUB_SHAREABLE_OPEN_MODES),
// matching HOVER_CARD, so the Hub never imports them.
const visualSearchSchema = z.object({
  openMode: z.enum([OPEN_MODE.VISUAL_SEARCH]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema.default("Google Lens"),
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) })
    .default(VISUAL_SEARCH_DEFAULT_ICON_URL),
  visualSearchOption: z
    .object({
      provider: z.enum(VISUAL_SEARCH_PROVIDER_IDS),
      openMode: z.enum([
        OPEN_MODE.POPUP,
        OPEN_MODE.TAB,
        OPEN_MODE.BACKGROUND_TAB,
        OPEN_MODE.WINDOW,
        OPEN_MODE.SIDE_PANEL,
      ]),
    })
    .default({ provider: "googleLens", openMode: OPEN_MODE.SIDE_PANEL }),
})

const PageActionStartSchema = z.object({
  type: z.literal(PAGE_ACTION_CONTROL.start),
  label: z.string(),
  url: z.string().optional(),
  mode: z.enum(["pageAction", "aiPrompt"]).optional(),
})

const PageActionEndSchema = z.object({
  type: z.literal(PAGE_ACTION_CONTROL.end),
  label: z.string(),
})

const PageActionNavigateSchema = z.object({
  type: z.literal(PAGE_ACTION_CONTROL.navigate),
  label: z.string(),
  url: z.string(),
})

const PageActionClickConditionSchema = z.object({
  actionType: z.nativeEnum(PAGE_ACTION_CONDITION_ACTION),
  conditionType: z.nativeEnum(PAGE_ACTION_CONDITION_TYPE),
  selector: z.string(),
  selectorType: z.nativeEnum(SelectorType),
  timeout: z.number().optional(),
  waitMs: z.number().optional(),
  waitWhen: z.string().optional(),
})

const PageActionClickSchema = z.object({
  type: z.enum([
    PAGE_ACTION_EVENT.click,
    PAGE_ACTION_EVENT.doubleClick,
    PAGE_ACTION_EVENT.tripleClick,
  ]),
  label: z.string(),
  selector: z.string(),
  selectorType: z.nativeEnum(SelectorType),
  condition: PageActionClickConditionSchema.optional(),
  waitClickableMs: z.number().optional(),
})

const PageActionInputSchema = z.object({
  type: z.literal(PAGE_ACTION_EVENT.input),
  label: z.string(),
  selector: z.string(),
  selectorType: z.nativeEnum(SelectorType),
  value: z.string(),
  clearBefore: z.boolean().optional(),
  clearBeforeIfPossible: z.boolean().optional(),
})

const PageActionKeyboardSchema = z.object({
  type: z.literal(PAGE_ACTION_EVENT.keyboard),
  label: z.string(),
  key: z.string(),
  code: z.string(),
  keyCode: z.number(),
  shiftKey: z.boolean(),
  ctrlKey: z.boolean(),
  altKey: z.boolean(),
  metaKey: z.boolean(),
  targetSelector: z.string(),
  selectorType: z.nativeEnum(SelectorType),
})

const PageActionScrollSchema = z.object({
  type: z.literal(PAGE_ACTION_EVENT.scroll),
  label: z.string(),
  x: z.number(),
  y: z.number(),
})

const PageActionFilePasteSchema = z.object({
  type: z.literal(PAGE_ACTION_EVENT.filePaste),
  label: z.string(),
  selector: z.string(),
  selectorType: z.nativeEnum(SelectorType),
  value: z.string(),
  fileName: z.string(),
  fileType: z.string(),
})

const PageActionParameterSchema = z.discriminatedUnion("type", [
  PageActionStartSchema,
  PageActionEndSchema,
  PageActionNavigateSchema,
  PageActionClickSchema,
  PageActionInputSchema,
  PageActionKeyboardSchema,
  PageActionScrollSchema,
  PageActionFilePasteSchema,
])

const PageActionStepSchema = z.object({
  id: z.string(),
  param: PageActionParameterSchema,
  delayMs: z.number().min(0).default(0),
  skipRenderWait: z.boolean().default(false),
})
export type PageActionStep = z.infer<typeof PageActionStepSchema>

export const USER_VARIABLE_NAME_MAX_LENGTH = 20

export const userVariableSchema = z.object({
  name: z
    .string()
    .min(1, { message: t("Option_userVariable_name_required") })
    .max(USER_VARIABLE_NAME_MAX_LENGTH, {
      message: t("Option_zod_string_max", [`${USER_VARIABLE_NAME_MAX_LENGTH}`]),
    })
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, {
      message: t("Option_zod_invalid_variable_name"),
    })
    .refine((name) => !isReservedVariableName(name), {
      message: t("Option_zod_reserved_variable_name"),
    }),
  value: z.string(),
})
export type UserVariableType = z.infer<typeof userVariableSchema>

const userVariablesSchema = z
  .array(userVariableSchema)
  .max(5)
  .superRefine((variables, ctx) => {
    const seenNames = new Set<string>()
    variables.forEach((variable, index) => {
      if (seenNames.has(variable.name)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "name"],
          message: t("Option_userVariable_name_duplicate"),
        })
      }
      seenNames.add(variable.name)
    })
  })

export const PageActionOption = z
  .object({
    startUrl: z.string(),
    pageUrl: z.string().optional(), // URL pattern for command enablement (currentTab only)
    openMode: z.nativeEnum(PAGE_ACTION_OPEN_MODE),
    steps: z.array(PageActionStepSchema),
    userVariables: userVariablesSchema.optional(),
    clearFirstInput: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.openMode === PAGE_ACTION_OPEN_MODE.CURRENT_TAB && !data.pageUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pageUrl"],
        message: t("zod_pageUrl_required_for_currentTab"),
      })
    }
  })

const pageActionSchema = z.object({
  openMode: z.enum([OPEN_MODE.PAGE_ACTION]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema,
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) }),
  popupOption: windowSizeSchema.optional(),
  pageActionOption: PageActionOption,
})

export const AiPromptOptionSchema = z
  .object({
    serviceId: z.string().min(1),
    prompt: z.string(),
    openMode: z.enum(SEARCH_OPEN_MODE),
  })
  .superRefine((data, ctx) => {
    if (countHtmlAttachments(data.prompt) > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prompt"],
        message: t("Option_zod_aiPrompt_multipleHtmlAttachments"),
      })
    }
  })

const aiPromptSchema = z.object({
  openMode: z.enum([OPEN_MODE.AI_PROMPT]),
  id: z.string(),
  parentFolderId: z.string().optional(),
  ...commandSourceSchema,
  title: commandTitleSchema,
  iconUrl: z
    .string()
    .url({ message: t("Option_zod_url") })
    .max(1000, { message: t("Option_zod_string_max", ["1000"]) }),
  popupOption: windowSizeSchema.optional(),
  aiPromptOption: AiPromptOptionSchema,
})

export const commandSchema = z.discriminatedUnion("openMode", [
  searchSchema,
  apiSchema,
  pageActionSchema,
  aiPromptSchema,
  linkPopupSchema,
  copySchema,
  textStyleSchema,
  hoverCardSchema,
  visualSearchSchema,
])

export type CommandSchemaType = z.infer<typeof commandSchema>
export type CommandsSchemaType = { commands: CommandSchemaType[] }

export const folderSchema = z
  .object({
    id: z.string(),
    title: z.string().min(1, { message: t("Option_zod_string_min", ["1"]) }),
    iconUrl: z.string().optional(),
    iconSvg: z.string().optional(),
    excludeFromGlobalIconColor: z.boolean().optional(),
    onlyIcon: z.boolean().optional(),
    parentFolderId: z.string().optional(),
    style: z.nativeEnum(FOLDER_STYLE).optional(),
  })
  .refine((data) => !isEmpty(data.iconUrl) || !isEmpty(data.iconSvg), {
    path: ["iconSvg"],
    message: t("Option_icon_required"),
  })

type FolderSchemaType = z.infer<typeof folderSchema>
export type FoldersSchemaType = { folders: FolderSchemaType[] }

export const popupPlacementSchema = z.object({
  side: z.nativeEnum(SIDE),
  align: z.nativeEnum(ALIGN),
  sideOffset: z
    .number({ message: t("Option_zod_number") })
    .min(0, { message: t("Option_zod_number_min", ["0"]) })
    .max(100, { message: t("Option_zod_number_max", ["100"]) })
    .default(0),
  alignOffset: z
    .number({ message: t("Option_zod_number") })
    .min(-100, { message: t("Option_zod_number_min", ["-100"]) })
    .max(100, { message: t("Option_zod_number_max", ["100"]) })
    .default(0),
})

export const ShortcutCommandSchema = z.object({
  id: z.string(),
  commandId: z.string().default(SHORTCUT_PLACEHOLDER),
  noSelectionBehavior: z
    .nativeEnum(SHORTCUT_NO_SELECTION_BEHAVIOR)
    .default(SHORTCUT_NO_SELECTION_BEHAVIOR.USE_CLIPBOARD),
})

export const shortcutSettingsSchema = z.object({
  shortcuts: z.array(ShortcutCommandSchema),
})

export const instantCommandSettingsSchema = z.object({
  enabled: z.boolean(),
  commandId: z.string().optional(),
  modifierKey: z.nativeEnum(KEYBOARD).or(z.literal(NO_MODIFIER_KEY)).optional(),
})

export const userStyleSchema = z.object({
  name: z.nativeEnum(STYLE_VARIABLE),
  value: z.string().or(z.number()),
})

export type UserStyleType = z.infer<typeof userStyleSchema>
export type UserStylesType = { userStyles: UserStyleType[] }
