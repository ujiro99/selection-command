import { Coffee, ShoppingBag } from "lucide-react"
import { t } from "@/services/i18n"
import { UTM_SOURCE, UTM_MEDIUM, withUtmParams } from "@shared"
import { getStoreUrls } from "@/services/installStore"
import css from "./Option.module.css"

const UTM_PARAMS = {
  source: UTM_SOURCE.OPTION_PAGE,
  medium: UTM_MEDIUM.LINK,
  campaign: "developer-support",
}
// The review page of the store the extension was installed from (#692).
const STORE_REVIEW_URL = withUtmParams(getStoreUrls().reviews, UTM_PARAMS)
const GITHUB_URL = "https://github.com/ujiro99/selection-command"
const COFFEE_URL = withUtmParams(
  "https://buymeacoffee.com/yujiro.takeda",
  UTM_PARAMS,
)

// Shared spacing for the menu item icons.
const ICON_CLASS = "mr-2 shrink-0"

export function DeveloperSupport() {
  return (
    <div className={css.menu}>
      <p className={css.menuLabel}>
        <span>{t("developersupport_title")}</span>
      </p>
      <a
        href={STORE_REVIEW_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={css.menuButton}
      >
        <ShoppingBag
          aria-hidden="true"
          size={18}
          className={`${ICON_CLASS} stroke-gray-600 dark:stroke-gray-400`}
        />
        {t("developersupport_review")}
      </a>
      <a
        href={GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={css.menuButton}
      >
        {/* Primer Octicons mark-github (MIT). See public/third-party. */}
        <svg
          aria-hidden="true"
          width={18}
          height={18}
          viewBox="0 0 16 16"
          fill="currentColor"
          className={`${ICON_CLASS} text-gray-600 dark:text-gray-400`}
        >
          <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
        </svg>
        {t("developersupport_github")}
      </a>
      <a
        href={COFFEE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={css.menuButton}
      >
        <Coffee
          size={18}
          className={`${ICON_CLASS} stroke-gray-600 dark:stroke-gray-400`}
        />
        {t("developersupport_coffee")}
      </a>
    </div>
  )
}
