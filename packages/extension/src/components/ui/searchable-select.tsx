import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { Check, ChevronDown, Search } from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export type SearchableOption = {
  value: string
  /** Short code in a column of its own, e.g. "JPY". */
  code?: string
  name: string
  /** Second name, shown in the same color as the name but fainter. */
  subName?: string
  /** Other words that find the option, not shown. */
  keywords?: string[]
}

type Props = {
  value: string
  onValueChange: (value: string) => void
  /** Shown first, apart from the others, e.g. one that follows the browser. */
  leadingOption?: SearchableOption
  options: SearchableOption[]
  searchLabel: string
  emptyLabel: string
  itemTestId?: (value: string) => string
}

/** Ignores case, accents and full width. */
const normalize = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()

/** The options that have every word of the query. */
function filterOptions(
  options: SearchableOption[],
  query: string,
): SearchableOption[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return options
  return options.filter((o) => {
    // Without spaces, so that "米ドル" and "米 ドル" are found alike.
    const fields = [o.code, o.name, o.subName, ...(o.keywords ?? [])].map((f) =>
      normalize(f ?? "").replace(/\s+/g, ""),
    )
    return words.every((w) => fields.some((f) => f.includes(w)))
  })
}

/** Select with a search field, for a long list of options. */
export const SearchableSelect = React.forwardRef<
  HTMLButtonElement,
  Props & Omit<React.ComponentPropsWithoutRef<"button">, "value">
>(
  (
    {
      value,
      onValueChange,
      leadingOption,
      options,
      searchLabel,
      emptyLabel,
      itemTestId,
      className,
      ...props
    },
    ref,
  ) => {
    const [open, setOpen] = React.useState(false)
    const inputRef = React.useRef<HTMLInputElement>(null)
    const selected = [leadingOption, ...options].find((o) => o?.value === value)
    return (
      // Modal, so that the list scrolls also inside a modal dialog.
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <button
            ref={ref}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            className={cn(
              "border-input bg-background ring-offset-background focus:ring-ring flex h-10 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm focus:ring-2 focus:ring-offset-2 focus:outline-hidden",
              className,
            )}
            {...props}
          >
            <span className="flex min-w-0 items-baseline gap-2">
              {selected?.code && (
                <span className="shrink-0 font-mono font-medium">
                  {selected.code}
                </span>
              )}
              <span className="truncate">{selected?.name ?? value}</span>
              {selected?.subName && (
                <span className="text-foreground/70 truncate text-xs">
                  <bdi>{selected.subName}</bdi>
                </span>
              )}
            </span>
            <ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverPrimitive.Portal>
          <PopoverContent
            align="start"
            collisionPadding={8}
            // Of a fixed height, so that it does not flip to the other side of the
            // trigger as the search shortens the list.
            className="bg-popover text-popover-foreground flex h-[min(400px,var(--radix-popover-content-available-height))] w-[max(var(--radix-popover-trigger-width),min(480px,90vw))] flex-col overflow-hidden border"
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              inputRef.current?.focus()
            }}
            // Back to the trigger, unlike the popups on web pages.
            onCloseAutoFocus={() => {}}
          >
            <OptionList
              inputRef={inputRef}
              value={value}
              leadingOption={leadingOption}
              options={options}
              searchLabel={searchLabel}
              emptyLabel={emptyLabel}
              itemTestId={itemTestId}
              onSelect={(v) => {
                onValueChange(v)
                setOpen(false)
              }}
            />
          </PopoverContent>
        </PopoverPrimitive.Portal>
      </Popover>
    )
  },
)
SearchableSelect.displayName = "SearchableSelect"

type OptionListProps = Omit<Props, "onValueChange"> & {
  inputRef: React.RefObject<HTMLInputElement>
  onSelect: (value: string) => void
}

/** Mounted while open, so each opening starts with an empty search. */
function OptionList({
  inputRef,
  value,
  leadingOption,
  options,
  searchLabel,
  emptyLabel,
  itemTestId,
  onSelect,
}: OptionListProps) {
  const id = React.useId()
  const listRef = React.useRef<HTMLDivElement>(null)
  const [query, setQuery] = React.useState("")
  const all = React.useMemo(
    () => (leadingOption ? [leadingOption, ...options] : options),
    [leadingOption, options],
  )
  const shown = React.useMemo(() => filterOptions(all, query), [all, query])
  const [active, setActive] = React.useState(() =>
    Math.max(
      0,
      all.findIndex((o) => o.value === value),
    ),
  )
  const hasCode = options.some((o) => o.code)

  // Follow the keyboard; on opening, this shows the selected option.
  React.useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView?.({ block: "nearest" })
  }, [active, query])

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Enter and the arrows belong to the input method while composing.
    if (e.nativeEvent.isComposing) return
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const step = e.key === "ArrowDown" ? 1 : -1
      setActive((i) => Math.min(Math.max(i + step, 0), shown.length - 1))
    } else if (e.key === "Enter") {
      // Never submit the form around.
      e.preventDefault()
      if (shown[active]) onSelect(shown[active].value)
    }
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 opacity-50" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-activedescendant={shown[active] && `${id}-${active}`}
          aria-label={searchLabel}
          placeholder={searchLabel}
          autoComplete="off"
          spellCheck={false}
          className="placeholder:text-muted-foreground h-10 w-full bg-transparent text-sm outline-hidden"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div
        ref={listRef}
        id={`${id}-list`}
        role="listbox"
        aria-label={searchLabel}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
      >
        {shown.map((o, i) => (
          <div
            key={o.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={o.value === value}
            data-active={i === active}
            data-testid={itemTestId?.(o.value)}
            className={cn(
              "grid cursor-default items-baseline gap-x-3 rounded-sm px-2 py-2 text-sm leading-snug select-none",
              o === leadingOption
                ? "grid-cols-[16px_1fr]"
                : hasCode
                  ? "grid-cols-[16px_36px_1fr_1fr]"
                  : "grid-cols-[16px_1fr_1fr]",
              i === active && "bg-hover",
            )}
            // Not on enter: the list also moves under a still pointer.
            onMouseMove={() => setActive(i)}
            onClick={() => onSelect(o.value)}
          >
            <Check
              className={cn(
                "size-4 self-center",
                o.value !== value && "invisible",
              )}
              aria-hidden
            />
            {o !== leadingOption && hasCode && (
              <span className="font-mono font-medium">{o.code}</span>
            )}
            <span>{o.name}</span>
            {o.subName && (
              <span className="text-popover-foreground/70 text-xs">
                <bdi>{o.subName}</bdi>
              </span>
            )}
          </div>
        ))}
      </div>
      {shown.length === 0 && (
        <p
          role="status"
          className="text-muted-foreground px-3 pb-6 text-center text-sm"
        >
          {emptyLabel}
        </p>
      )}
    </>
  )
}
