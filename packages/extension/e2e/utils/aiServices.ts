import type { BrowserContext } from "@playwright/test"
import { getServiceWorker } from "./windows"

export const FAKE_AI_SERVICE_ID = "e2e-test-ai"

/**
 * Makes the test page a fake AI service: its textarea is the prompt input.
 * It has no editor that takes a pasted file, so a file attachment goes to
 * the page's file input (#fileInput), where the test can read it.
 * The service is put into today's cache of the AI service list, which the
 * extension uses instead of fetching the list.
 */
export const addFakeAiService = async (
  context: BrowserContext,
  url: string,
): Promise<void> => {
  const sw = await getServiceWorker(context)
  await sw.evaluate(
    async ({ id, url }) => {
      type Service = { id: string }
      const { caches } = (await chrome.storage.local.get("caches")) as {
        caches?: { aiServices?: { services?: Service[] } }
      }
      const services = (caches?.aiServices?.services ?? []).filter(
        (s) => s.id !== id,
      )
      services.push({
        id,
        name: "E2E Test AI",
        url,
        inputSelectors: ["textarea"],
        submitSelectors: [],
        faviconUrl: "https://www.google.com/favicon.ico",
      } as Service)
      await chrome.storage.local.set({
        caches: {
          ...(caches ?? {}),
          aiServices: {
            date: new Date().toISOString().slice(0, 10),
            version: chrome.runtime.getManifest().version,
            services,
          },
        },
      })
    },
    { id: FAKE_AI_SERVICE_ID, url },
  )
}
