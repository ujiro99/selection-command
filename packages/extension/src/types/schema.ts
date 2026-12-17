import { z } from "zod"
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
    .default(
      "https://cdn0.iconfinder.com/data/icons/phosphor-light-vol-2/256/copy-light-1024.png",
    ),
  copyOption: z.nativeEnum(COPY_OPTION).default(COPY_OPTION.DEFAULT),
})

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
    .default(
      "https://cdn0.iconfinder.com/data/icons/phosphor-light-vol-3/256/paint-brush-light-1024.png",
    ),
})

// A "文" glyph in a speech bubble. URL-encoded rather than base64 to stay
// within the 1000-character limit of iconUrl.
export const HOVER_CARD_DEFAULT_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' width='24' height='24' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 10.5C2 9.73 2.01 8.98 2.04 8.25C2.12 5.88 2.16 4.69 3.13 3.72C4.1 2.74 5.32 2.69 7.76 2.59C9.1 2.53 10.52 2.5 12 2.5C13.48 2.5 14.9 2.53 16.24 2.59C18.68 2.69 19.9 2.74 20.87 3.72C21.84 4.69 21.88 5.88 21.96 8.25C21.99 8.98 22 9.73 22 10.5C22 11.27 21.99 12.02 21.96 12.75C21.88 15.12 21.84 16.31 20.87 17.28C19.9 18.26 18.68 18.31 16.24 18.41C15.51 18.44 14.75 18.47 13.97 18.48C13.23 18.5 12.86 18.5 12.53 18.63C12.21 18.75 11.93 18.99 11.38 19.46L9.21 21.32C9.07 21.44 8.9 21.5 8.73 21.5C8.33 21.5 8 21.17 8 20.77V18.42C7.92 18.42 7.84 18.42 7.76 18.41C5.32 18.31 4.1 18.26 3.13 17.28C2.16 16.31 2.12 15.12 2.04 12.75C2.01 12.02 2 11.27 2 10.5Z'/%3E%3Cpath d='M12 7.5V6M8 7.5H16M9 15C11.71 13.19 13.85 10.77 14.5 7.5M13.5 13.5C11.89 12.21 11.03 10.83 10.68 10'/%3E%3C/svg%3E"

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
      provider: z.enum(["translate"]),
      targetLanguage: z.string().optional(),
      wordLookup: z.boolean().optional(),
    })
    .default({ provider: "translate" }),
  // Size of the hover window and the kept window, saved when the user
  // resizes either.
  popupOption: windowSizeSchema.optional(),
  // Size of the content in Picture-in-Picture, saved when the user resizes
  // the PiP window.
  pictureInPictureOption: windowSizeSchema.optional(),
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

export const userStyleSchema = z.object({
  name: z.nativeEnum(STYLE_VARIABLE),
  value: z.string().or(z.number()),
})

export type UserStyleType = z.infer<typeof userStyleSchema>
export type UserStylesType = { userStyles: UserStyleType[] }
