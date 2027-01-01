export const VISUAL_SEARCH_ALL_URLS_ORIGIN = "<all_urls>" as const

const ALL_URLS_PERMISSION: chrome.permissions.Permissions = {
  origins: [VISUAL_SEARCH_ALL_URLS_ORIGIN],
}

export const hasAllUrlsCapturePermission = async (): Promise<boolean> => {
  try {
    if (!chrome?.permissions?.contains) return false
    return await chrome.permissions.contains(ALL_URLS_PERMISSION)
  } catch {
    return false
  }
}

/**
 * Must only be invoked from an explicit user action (e.g. button click).
 */
export const requestAllUrlsCapturePermission = async (): Promise<boolean> => {
  try {
    if (!chrome?.permissions?.request) return false
    return await chrome.permissions.request(ALL_URLS_PERMISSION)
  } catch {
    return false
  }
}

export const revokeAllUrlsCapturePermission = async (): Promise<boolean> => {
  try {
    if (!chrome?.permissions?.remove) return false
    return await chrome.permissions.remove(ALL_URLS_PERMISSION)
  } catch {
    return false
  }
}

export const isCapturePermissionError = (message: string): boolean => {
  const lower = message.toLowerCase()
  return (
    lower.includes("either the '<all_urls>' or 'activetab'") ||
    (lower.includes("activetab") && lower.includes("permission is required"))
  )
}
