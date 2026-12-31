import React, { useRef } from "react"
import { Pencil } from "lucide-react"
import { Tooltip } from "@/components/Tooltip"
import { t } from "@/services/i18n"
import { cn } from "@/lib/utils"

type EditButtonProps = {
  onClick: () => void
  size?: number
  className?: string
  classNameIcon?: string
  "data-testid"?: string
}

export const EditButton = ({
  onClick,
  size = 16,
  className,
  classNameIcon,
  "data-testid": dataTestId,
}: EditButtonProps) => {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const handleClick = (e: React.SyntheticEvent) => {
    onClick()
    e.preventDefault()
  }
  return (
    <>
      <button
        type="button"
        ref={buttonRef}
        className={cn(
          "outline-gray-200 dark:outline-gray-800 p-2 rounded-md transition hover:bg-sky-100 dark:hover:bg-sky-900/40 hover-grow-sm group/edit-button",
          className,
        )}
        onClick={handleClick}
        data-testid={dataTestId}
      >
        <Pencil
          className={cn(
            "stroke-gray-500 dark:stroke-gray-400 group-hover/edit-button:stroke-sky-500 dark:group-hover/edit-button:stroke-sky-400",
            classNameIcon,
          )}
          size={size}
        />
      </button>
      <Tooltip
        positionElm={buttonRef.current}
        text={t("Option_edit_tooltip")}
      />
    </>
  )
}
