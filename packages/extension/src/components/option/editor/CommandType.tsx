import { forwardRef } from "react"
import {
  Search,
  Code,
  Play,
  Link,
  Clipboard,
  Paintbrush,
  EllipsisVertical,
  BotMessageSquare,
  ScanSearch,
  Languages,
} from "lucide-react"
import { ExchangeDollar } from "@/components/icon/ExchangeDollar"
import { cn } from "@/lib/utils"

import { COMMAND_TYPE, COMMAND_TYPE_METADATA } from "@/const"
import { t as _t } from "@/services/i18n"
import { TEST_IDS } from "@/testIds"

const t = (key: string, p?: string[]) => _t(`Option_${key}`, p)

// Map icon names to the icon components: Lucide, and one of Hugeicons
const IconMap = {
  Search,
  Code,
  Play,
  Link,
  Clipboard,
  Paintbrush,
  EllipsisVertical,
  BotMessageSquare,
  ScanSearch,
  Languages,
  ExchangeDollar,
} as const

interface CommandTypeProps {
  type: COMMAND_TYPE
  onClick: (type: COMMAND_TYPE) => void
  compact?: boolean
  disabled?: boolean
}

export const CommandType = forwardRef<HTMLButtonElement, CommandTypeProps>(
  ({ type, onClick, compact, disabled }: CommandTypeProps, ref) => {
    const metadata = COMMAND_TYPE_METADATA[type]
    const IconComponent = IconMap[metadata.iconName as keyof typeof IconMap]

    return (
      <button
        key={type}
        type="button"
        className={cn(
          "group px-4 py-2 border rounded-lg transition-all duration-200 text-left",
          !disabled &&
            "dark:bg-(--sc-input-bg) dark:border-input hover:bg-hover hover:border-gray-300 dark:hover:border-gray-600",
          !compact && "hover:shadow-md",
        )}
        onClick={() => onClick(type)}
        disabled={disabled}
        ref={ref}
        data-testid={TEST_IDS.commandType(type)}
      >
        <div
          className={cn(
            "flex items-center ",
            compact ? "min-w-32 flex-row space-x-2" : "flex-col space-y-2",
          )}
        >
          <div
            className={cn(
              "rounded-full bg-gray-100 dark:bg-gray-700/80 transition-colors",
              !disabled &&
                "group-hover:bg-gray-200 dark:group-hover:bg-gray-600",
              compact ? "p-2" : "p-3",
            )}
          >
            <IconComponent
              size={compact ? 16 : 20}
              className={cn(
                "text-gray-600 dark:text-gray-400 ",
                !disabled &&
                  "group-hover:text-gray-700 dark:group-hover:text-gray-300",
              )}
            />
          </div>
          <div className="text-center space-y-1">
            <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {t(metadata.titleKey)}
            </h4>
            {!compact && (
              <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-3">
                {t(metadata.descKey)}
              </p>
            )}
          </div>
        </div>
      </button>
    )
  },
)
