import { useEffect, useState, useRef, useMemo } from "react"
import { useForm, useFieldArray } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Save,
  BookOpen,
  ArrowUpAZ,
  ArrowDownZA,
  ArrowUp10,
  ArrowDown01,
  CalendarArrowDown,
  CalendarArrowUp,
  Search,
  Globe,
} from "lucide-react"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogPortal,
} from "@/components/ui/dialog"
import { Form, FormControl, FormField, FormItem } from "@/components/ui/form"
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/Tooltip"
import { EditButton } from "@/components/option/EditButton"
import { RemoveButton } from "@/components/option/RemoveButton"
import { InputField } from "@/components/option/field/InputField"
import { SelectField } from "@/components/option/field/SelectField"
import { PopupPlacementField } from "@/components/option/field/PopupPlacementField"
import { PopupPlacement } from "@/services/option/defaultSettings"
import { t as _t } from "@/services/i18n"
const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)
import { ANALYTICS_EVENTS, sendEvent } from "@/services/analytics"
import { POPUP_ENABLED, LINK_COMMAND_ENABLED, INHERIT, SCREEN } from "@/const"
import { e2a, cn, scrollToSelector } from "@/lib/utils"
import { getGoogleFaviconUrl, isPrivateHost } from "@/lib/favicon"
import type { PageRule, PopupPlacementOrInherit } from "@/types"
import { popupPlacementSchema } from "@/types/schema"
import { TEST_IDS } from "@/testIds"

import css from "@/components/ui/collapsible.module.css"

export const pageRuleSchema = z.object({
  urlPattern: z.string().url({ message: t("zod_url") }),
  popupEnabled: z.nativeEnum(POPUP_ENABLED),
  popupPlacement: z.union([z.literal("inherit"), popupPlacementSchema]),
  linkCommandEnabled: z.nativeEnum(LINK_COMMAND_ENABLED),
  createdAt: z.number().optional(),
})

const pageRulesSchema = z.object({
  pageRules: z.array(pageRuleSchema),
})

type pageRulesType = z.infer<typeof pageRulesSchema>

const DefaultRule = {
  urlPattern: "",
  popupEnabled: POPUP_ENABLED.ENABLE,
  popupPlacement: INHERIT as PopupPlacementOrInherit,
  linkCommandEnabled: LINK_COMMAND_ENABLED.INHERIT,
}

type PageRuleListProps = {
  control: any
  linkCommandEnabled: LINK_COMMAND_ENABLED
}

type SortBy = "domain" | "createdAt" | "priority"

const SortByArrow = ({
  sortBy,
  sortOrder,
}: {
  sortBy: SortBy
  sortOrder: "asc" | "desc"
}) => {
  if (sortBy === "domain") {
    return sortOrder === "asc" ? (
      <ArrowUpAZ size={18} className="stroke-gray-500 dark:stroke-gray-400" />
    ) : (
      <ArrowDownZA size={18} className="stroke-gray-500 dark:stroke-gray-400" />
    )
  } else if (sortBy === "createdAt") {
    return sortOrder === "asc" ? (
      <CalendarArrowUp
        size={18}
        className="stroke-gray-500 dark:stroke-gray-400"
      />
    ) : (
      <CalendarArrowDown
        size={18}
        className="stroke-gray-500 dark:stroke-gray-400"
      />
    )
  }
  return sortOrder === "asc" ? (
    <ArrowUp10 size={18} className="stroke-gray-500 dark:stroke-gray-400" />
  ) : (
    <ArrowDown01 size={18} className="stroke-gray-500 dark:stroke-gray-400" />
  )
}

const extractDomain = (urlPattern: string): string => {
  try {
    return new URL(urlPattern.replace(/\*/g, "x")).hostname
  } catch {
    // Fallback for regex-style patterns: extract domain-like substring
    const match = urlPattern.match(/https?:\/\/([^/\\*^$[\](){}|?+.]+)/)
    return match ? match[1] : urlPattern
  }
}

/**
 * The favicon of the site a URL pattern points at, or undefined when the
 * pattern must not be sent to the external favicon service: a private host
 * (see isPrivateHost), or a pattern that is not an absolute URL, whose host
 * cannot be judged. Patterns are regular expressions, and the URL parser reads
 * the backslash of an escaped dot (`www\.example\.com`) as a path separator,
 * so the dots are unescaped first.
 */
const getPatternFaviconUrl = (urlPattern: string): string | undefined => {
  const url = urlPattern.replaceAll("\\.", ".")
  try {
    new URL(url)
  } catch {
    return undefined
  }
  return isPrivateHost(url) ? undefined : getGoogleFaviconUrl(url)
}

export const PageRuleList = ({
  control,
  linkCommandEnabled,
}: PageRuleListProps) => {
  const [dialogOpen, _setDialogOpen] = useState(false)
  const editorRef = useRef(DefaultRule)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const editParamHandledRef = useRef(false)
  const [sortBy, setSortBy] = useState<SortBy>("priority")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc")
  const [urlPatternQuery, setUrlPatternQuery] = useState("")

  const setDialogOpen = (open: boolean) => {
    _setDialogOpen(open)
    if (!open) {
      editorRef.current = DefaultRule
    }
  }

  const pageRuleArray = useFieldArray<pageRulesType, "pageRules", "_id">({
    control: control,
    name: "pageRules",
    keyName: "_id",
  })

  // Auto-open the dialog when addPageRule or editPageRule URL param is set.
  // location.search is fixed at page load (the service worker opens or navigates
  // the tab with these params via openOptionPage), so it is safe to read it
  // without adding it to the dependency array.
  useEffect(() => {
    if (editParamHandledRef.current) return
    const params = new URLSearchParams(location.search)
    const addPattern = params.get("addPageRule")
    const editPattern = params.get("editPageRule")

    if (!addPattern && !editPattern) {
      editParamHandledRef.current = true
      return
    }

    if (addPattern) {
      editParamHandledRef.current = true
      const url = new URL(location.href)
      url.searchParams.delete("addPageRule")
      history.replaceState(null, "", url)
      editorRef.current = { ...DefaultRule, urlPattern: addPattern }
      setDialogOpen(true)
      setTimeout(() => scrollToSelector("#pageRules"), 200)
      return
    }

    // Wait until settings are loaded from Chrome storage (fields starts as empty default)
    if (pageRuleArray.fields.length === 0) return
    editParamHandledRef.current = true
    const url = new URL(location.href)
    url.searchParams.delete("editPageRule")
    history.replaceState(null, "", url)
    const field = pageRuleArray.fields.find((f) => f.urlPattern === editPattern)
    if (field) {
      editorRef.current = field
      setDialogOpen(true)
      setTimeout(
        () => scrollToSelector(`[id="pageRule-${field.urlPattern}"]`),
        200,
      )
    }
  }, [pageRuleArray.fields])

  const handleSortByChange = (column: SortBy) => {
    setSortBy(column)
    setSortOrder("asc")
  }

  const handleSortOrderToggle = () => {
    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
  }

  const sortedFilteredFields = useMemo(() => {
    // Preserve original indices for correct remove/update operations
    let items = pageRuleArray.fields.map((field, index) => ({ field, index }))

    // Filter by URL
    if (urlPatternQuery.trim()) {
      items = items.filter(({ field }) => {
        try {
          const re = new RegExp(urlPatternQuery)
          return re.test(field.urlPattern)
        } catch {
          return false
        }
      })
    }

    // Sort
    items.sort((a, b) => {
      let cmp: number
      if (sortBy === "domain") {
        cmp = extractDomain(a.field.urlPattern).localeCompare(
          extractDomain(b.field.urlPattern),
        )
      } else if (sortBy === "createdAt") {
        const aTime = a.field.createdAt ?? 0
        const bTime = b.field.createdAt ?? 0
        cmp = aTime - bTime
      } else {
        // priority: preserve original array order
        cmp = a.index - b.index
      }
      return sortOrder === "asc" ? cmp : -cmp
    })

    return items
  }, [pageRuleArray.fields, sortBy, sortOrder, urlPatternQuery])

  const upsert = (rule: PageRule, originalUrlPattern: string) => {
    const index = pageRuleArray.fields.findIndex(
      (field) => field.urlPattern === originalUrlPattern,
    )
    if (index === -1) {
      pageRuleArray.append({ ...rule, createdAt: Date.now() })
      sendEvent(ANALYTICS_EVENTS.PAGE_RULE_CREATE, {}, SCREEN.OPTION)
    } else {
      const existingCreatedAt = pageRuleArray.fields[index].createdAt
      pageRuleArray.update(index, { ...rule, createdAt: existingCreatedAt })
    }
  }

  return (
    <FormField
      control={control}
      name="pageRules"
      render={() => (
        <FormItem className="relative">
          <div
            className="absolute -top-11"
            style={
              {
                left: addButtonRef.current?.offsetWidth
                  ? `calc(100% - ${addButtonRef.current?.offsetWidth}px)`
                  : 0,
              } as React.CSSProperties
            }
          >
            <Button
              type="button"
              variant="outline"
              className="px-2 rounded-md transition font-mono hover:bg-hover hover:mr-1 hover-grow-md group"
              onClick={() => setDialogOpen(true)}
              ref={addButtonRef}
              data-testid={TEST_IDS.pageRuleAddButton}
            >
              <BookOpen />
              {t("pageRules")
                .split(" ")
                .map((w) => (
                  <span key={w}>{w}</span>
                ))}
            </Button>
            <Tooltip
              positionElm={addButtonRef.current}
              text={t("pageRules_tooltip")}
            />
          </div>
          <div className="flex gap-4 mt-4">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 pointer-events-none"
              />
              <input
                type="text"
                value={urlPatternQuery}
                onChange={(e) => setUrlPatternQuery(e.target.value)}
                placeholder={t("pageRules_filter_placeholder")}
                className="w-full pl-7 pr-3 h-8 text-sm rounded-md border border-input bg-white dark:bg-gray-900 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-sm text-gray-600 dark:text-gray-400 mr-1 shrink-0">
                {t("pageRules_sortBy")}
              </span>
              <Select onValueChange={handleSortByChange} value={sortBy}>
                <SelectTrigger className="text-sm h-8 w-auto min-w-28 rounded-lg transition-colors duration-150 hover:bg-hover">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {(["priority", "domain", "createdAt"] as SortBy[]).map(
                      (column) => (
                        <SelectItem
                          value={column}
                          key={column}
                          className="hover:bg-hover focus:bg-hover"
                        >
                          {t(`pageRules_sortBy_${column}`)}
                        </SelectItem>
                      ),
                    )}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <button
                type="button"
                onClick={handleSortOrderToggle}
                className="px-1.5 py-1 border border-input shadow-xs bg-white dark:bg-gray-900 rounded-lg hover:bg-hover transition duration-50 leading-none"
              >
                <SortByArrow sortBy={sortBy} sortOrder={sortOrder} />
              </button>
            </div>
          </div>
          <FormControl>
            <ul>
              {sortedFilteredFields.map(
                ({ field, index: originalIndex }, renderIndex) => {
                  const faviconUrl = getPatternFaviconUrl(field.urlPattern)
                  return (
                    <li
                      key={field._id}
                      id={`pageRule-${field.urlPattern}`}
                      className={cn(
                        "flex items-center gap-2 px-2 py-1",
                        renderIndex !== 0 ? "border-t" : "",
                      )}
                    >
                      <div className="flex-1 px-1 py-2 overflow-hidden">
                        <p className="flex items-center">
                          {faviconUrl != null ? (
                            <img
                              src={faviconUrl}
                              alt="favicon"
                              className="w-5 h-5 inline-block mr-2 rounded-sm"
                            />
                          ) : (
                            <Globe
                              aria-hidden="true"
                              data-testid={TEST_IDS.pageRuleFallbackIcon}
                              className="w-5 h-5 inline-block mr-2 shrink-0 stroke-gray-400 dark:stroke-gray-500"
                            />
                          )}
                          <span className="text-base font-mono truncate">
                            {field.urlPattern}
                          </span>
                        </p>
                        <ul className="mt-1 text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-3 gap-y-1">
                          <li>
                            {t("popupEnabled")}: {t(`${field.popupEnabled}`)}
                          </li>
                          <li>
                            {t("popupPlacement")}:{" "}
                            {field.popupPlacement === INHERIT
                              ? t("inherit")
                              : `${field.popupPlacement.side} ${field.popupPlacement.align}`}
                          </li>
                          <li>
                            {t("linkCommandEnabled")}:{" "}
                            {t(
                              `linkCommand_enabled${field.linkCommandEnabled}`,
                              [t(`linkCommand_enabled${linkCommandEnabled}`)],
                            )}
                          </li>
                        </ul>
                      </div>
                      <div className="flex gap-0.5 items-center">
                        <EditButton
                          data-testid={TEST_IDS.pageRuleEditButton}
                          onClick={() => {
                            editorRef.current = field
                            setDialogOpen(true)
                          }}
                        />
                        <RemoveButton
                          title={field.urlPattern}
                          iconUrl={faviconUrl}
                          onRemove={() => pageRuleArray.remove(originalIndex)}
                        />
                      </div>
                    </li>
                  )
                },
              )}
            </ul>
          </FormControl>
          <PageRuleDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            onSubmit={(rule) => upsert(rule, editorRef.current.urlPattern)}
            linkCommandEnabled={linkCommandEnabled}
            rule={editorRef.current ?? DefaultRule}
          />
        </FormItem>
      )}
    />
  )
}

type PageRuleDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (rule: PageRule) => void
  linkCommandEnabled: LINK_COMMAND_ENABLED
  rule?: PageRule
}

export const PageRuleDialog = ({
  open,
  onOpenChange,
  onSubmit,
  linkCommandEnabled,
  rule,
}: PageRuleDialogProps) => {
  const form = useForm<z.infer<typeof pageRuleSchema>>({
    resolver: zodResolver(pageRuleSchema),
    mode: "onChange",
  })
  const { register, reset, setValue, watch } = form
  const popupPlacement = watch("popupPlacement")
  const [isCollapsibleOpen, setIsCollapsibleOpen] = useState(false)

  const urlPatternInputProps = {
    type: "string",
    "data-testid": TEST_IDS.pageRuleUrlPatternInput,
    ...register("urlPattern", {}),
  }

  const handlePopupPlacementSubmit = (
    data: z.infer<typeof popupPlacementSchema>,
  ) => {
    setValue("popupPlacement", data)
  }

  const handleInheritChange = (inherit: boolean) => {
    setValue("popupPlacement", inherit ? INHERIT : PopupPlacement)
    setIsCollapsibleOpen(!inherit)
  }

  const resetRef = useRef(0)
  useEffect(() => {
    clearTimeout(resetRef.current)
    if (rule != null && rule.urlPattern !== DefaultRule.urlPattern) {
      reset(rule)
      setIsCollapsibleOpen(rule.popupPlacement !== INHERIT)
    } else {
      resetRef.current = window.setTimeout(() => {
        reset(DefaultRule)
        setIsCollapsibleOpen(false)
      }, 200)
    }
  }, [rule, reset])

  const isUpdate = rule != null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              <BookOpen />
              {t("pageRules_add")}
            </DialogTitle>
          </DialogHeader>
          <DialogDescription>{t("pageRules_add_desc")}</DialogDescription>
          <Form {...form}>
            <div id="PageRuleDialog" className="space-y-4">
              <InputField
                control={form.control}
                name="urlPattern"
                formLabel={t("urlPattern")}
                inputProps={urlPatternInputProps}
              />
              <SelectField
                control={form.control}
                name="popupEnabled"
                formLabel={t("popupEnabled")}
                options={e2a(POPUP_ENABLED).map((mode) => ({
                  name: t(`${mode}`),
                  value: mode,
                }))}
              />
              <SelectField
                control={form.control}
                name="linkCommandEnabled"
                formLabel={t("linkCommandEnabled")}
                options={e2a(LINK_COMMAND_ENABLED).map((opt) => ({
                  name: t(`linkCommand_enabled${opt}`, [
                    t(`linkCommand_enabled${linkCommandEnabled}`),
                  ]),
                  value: opt,
                }))}
              />
              <div className="space-y-2 pt-2">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="inheritPopupPlacement"
                    checked={popupPlacement === INHERIT}
                    onChange={(e) => handleInheritChange(e.target.checked)}
                    className="rounded-sm border-gray-300 dark:border-gray-700 cursor-pointer"
                  />
                  <label
                    htmlFor="inheritPopupPlacement"
                    className="text-sm cursor-pointer"
                  >
                    {t("inheritPopupPlacement")}
                  </label>
                </div>
                <Collapsible
                  open={isCollapsibleOpen}
                  onOpenChange={setIsCollapsibleOpen}
                  className={cn(css.collapse, "flex flex-col items-end")}
                >
                  <CollapsibleContent
                    className={cn(
                      css.CollapsibleContent,
                      "w-full space-y-3 pt-2",
                    )}
                  >
                    <PopupPlacementField
                      onSubmit={handlePopupPlacementSubmit}
                      defaultValues={
                        typeof popupPlacement === "string"
                          ? PopupPlacement
                          : popupPlacement
                      }
                    />
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </div>
          </Form>
          <DialogFooter>
            <DialogClose asChild>
              <Button size="lg" type="button" variant="secondary">
                {t("labelCancel")}
              </Button>
            </DialogClose>
            <Button
              size="lg"
              type="button"
              data-testid={TEST_IDS.pageRuleSaveButton}
              onClick={form.handleSubmit((data) => {
                onSubmit(data as PageRule)
                onOpenChange(false)
                reset(DefaultRule)
              })}
            >
              <Save />
              {isUpdate ? t("labelUpdate") : t("labelSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  )
}
