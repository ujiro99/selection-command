import React from "react"
import { t } from "@/services/i18n"
import {
  MessageSquareMore,
  SquareTerminal,
  Eye,
  BookOpen,
  Paintbrush,
  Keyboard,
  AppWindow,
  ShieldCheck,
} from "lucide-react"
import { ZapMotion } from "@/components/icon/ZapMotion"
import styles from "./TableOfContents.module.css"
import optionCss from "./Option.module.css"

type Props = {
  onClick: (hash: string) => void
}

export const TableOfContents = (props: Props) => {
  const properties = [
    "startupMethod",
    "commands",
    "shortcuts",
    "instantCommand",
    "linkCommand",
    "windowSettings",
    "pageRules",
    "userStyles",
    "privacy",
  ]

  const labels = properties.reduce(
    (a, p) => ({ ...a, [p]: t(`Option_${p}`) }),
    {},
  ) as Record<string, string>

  const onClick = (e: React.SyntheticEvent<HTMLButtonElement>) => {
    const target = e.currentTarget.dataset.target
    const hash = `#${target}`
    props.onClick(hash)
  }

  return (
    <ul className={styles.container}>
      <span className={styles.label}>Menu</span>
      {properties.map((p) => (
        <li className={styles.item} key={p}>
          <button
            type="button"
            className={optionCss.menuButton}
            onClick={onClick}
            data-target={p}
          >
            <Icon
              name={p}
              size={18}
              className="mr-2 stroke-gray-600 dark:stroke-gray-400"
            />
            <span>{labels[p]}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const Icon = ({
  name,
  size,
  className,
}: {
  name: string
  size: number
  className: string
}) => {
  switch (name) {
    case "startupMethod":
      return <MessageSquareMore size={size} className={className} />
    case "commands":
      return <SquareTerminal size={size} className={className} />
    case "linkCommand":
      return <Eye size={size} className={className} />
    case "shortcuts":
      return <Keyboard size={size} className={className} />
    case "instantCommand":
      return <ZapMotion size={size} className={className} />
    case "windowSettings":
      return <AppWindow size={size} className={className} />
    case "pageRules":
      return <BookOpen size={size} className={className} />
    case "userStyles":
      return <Paintbrush size={size} className={className} />
    case "privacy":
      return <ShieldCheck size={size} className={className} />
    default:
      return null
  }
}
