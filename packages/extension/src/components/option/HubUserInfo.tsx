import { LogIn } from "lucide-react"
import { t } from "@/services/i18n"
import { NEW_HUB_URL } from "@/const"
import { useHubUser } from "@/hooks/option/useHubUser"
import { HUB_LINK_ROUTE } from "@/services/analytics"
import { recordHubLinkClick } from "@/services/optionScreenAnalytics"
import { UTM_SOURCE, UTM_MEDIUM, withUtmParams } from "@shared"

const HUB_LOGIN_LINK = withUtmParams(`${NEW_HUB_URL}/auth/login`, {
  source: UTM_SOURCE.OPTION_PAGE,
  medium: UTM_MEDIUM.LINK,
})

export function HubUserInfo() {
  const hubUser = useHubUser()

  if (hubUser) {
    return (
      <div className="flex items-center gap-2">
        {hubUser.image && (
          <img
            className="rounded-full size-6"
            src={hubUser.image}
            alt={hubUser.name}
            width="24"
            height="24"
          />
        )}
        <span className="font-mono text-sm text-gray-700 dark:text-gray-300">
          {hubUser.name}
        </span>
      </div>
    )
  }

  return (
    <a
      href={HUB_LOGIN_LINK}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => recordHubLinkClick(HUB_LINK_ROUTE.LOGIN)}
      className="inline-flex items-center px-2 py-1 rounded-lg text-xs text-gray-600 dark:text-gray-400 border border-gray-300 dark:border-gray-700 hover:bg-hover hover-grow-md transition"
    >
      <LogIn size={16} className="mr-2 stroke-gray-600 dark:stroke-gray-400" />
      {t("hub_login")}
    </a>
  )
}
