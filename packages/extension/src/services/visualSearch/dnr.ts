/**
 * Session DNR rule IDs owned by Visual Search.
 * Kept well outside the [1, 2, 3] range used by Content-Disposition rules in
 * services/chrome.ts so both subsystems can manage their own rules safely.
 */
export const GOOGLE_LENS_DNR_RULE_ID = 9001

export const VISUAL_SEARCH_DNR_RULE_IDS: readonly number[] = [
  GOOGLE_LENS_DNR_RULE_ID,
]

/**
 * Whether the given session rule ID is managed by Visual Search.
 */
export const isVisualSearchDnrRuleId = (id: number): boolean =>
  VISUAL_SEARCH_DNR_RULE_IDS.includes(id)

/**
 * Ensure the narrowly scoped rule that strips the Origin request header on
 * POST requests to https://lens.google.com/v3/upload is installed.
 *
 * Extension service-worker fetch() sends `Origin: chrome-extension://<id>`,
 * which Google Lens rejects with HTTP 403. Removing only that header for this
 * single endpoint lets the public web upload endpoint respond with HTTP 303.
 */
export const ensureGoogleLensDnrRule = async (): Promise<void> => {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [GOOGLE_LENS_DNR_RULE_ID],
    addRules: [
      {
        id: GOOGLE_LENS_DNR_RULE_ID,
        priority: 1,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          requestHeaders: [
            {
              header: "Origin",
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
            },
          ],
        },
        condition: {
          urlFilter: "||lens.google.com/v3/upload",
          requestMethods: [chrome.declarativeNetRequest.RequestMethod.POST],
          resourceTypes: [
            chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
          ],
        },
      },
    ],
  })
}

/**
 * Remove all session DNR rules managed by Visual Search.
 */
export const removeVisualSearchDnrRules = async (): Promise<void> => {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [...VISUAL_SEARCH_DNR_RULE_IDS],
  })
}
