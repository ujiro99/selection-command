import { OPEN_MODE, OPTION_FOLDER } from "@/const"
import { t } from "@/services/i18n"

// Lucide "settings" (ISC, see public/third-party).
const SETTINGS_ICON_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E"

export const OptionSettings = {
  folder: {
    id: OPTION_FOLDER,
    title: "Option",
    iconUrl:
      "https://cdn0.iconfinder.com/data/icons/evericons-24px-vol-1/24/more-vertical-1024.png",
    onlyIcon: true,
  },
  commands: [
    {
      id: "$$option-1",
      title: t("labelOption"),
      searchUrl: "",
      iconUrl: SETTINGS_ICON_URL,
      openMode: OPEN_MODE.OPTION,
      parentFolderId: OPTION_FOLDER,
    },
    {
      id: "$$option-2",
      title: t("labelAddPageRule"),
      searchUrl: "",
      iconUrl:
        "https://cdn1.iconfinder.com/data/icons/freeline/32/add_cross_new_plus_create-512.png",
      openMode: OPEN_MODE.ADD_PAGE_RULE,
      parentFolderId: OPTION_FOLDER,
    },
  ],
}
