import { createContext, useContext } from "react"

export type ResolvedTheme = "light" | "dark"

/**
 * The resolved theme, provided by the root that calls useTheme. Lets deeply
 * nested components (e.g. every menu icon) read it without each one loading
 * the settings.
 * Outside a provider it silently falls back to "light", so every new entry
 * point (e.g. a side panel) must provide it from its own useTheme call.
 *
 * Kept apart from useTheme, which loads the settings service and its storage
 * listeners, so components that only read the theme stay free of it.
 */
export const themeContext = createContext<ResolvedTheme>("light")

export const useThemeContext = (): ResolvedTheme => useContext(themeContext)
