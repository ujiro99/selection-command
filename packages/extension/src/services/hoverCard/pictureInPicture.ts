/*
 * Document Picture-in-Picture for the hover card window.
 * The window page moves its content into an always-on-top PiP window, so the
 * result stays visible over the page the user is reading.
 * The PiP window is opened from the extension page (not from a web page), so
 * it does not close when the user navigates the page being read.
 *
 * https://developer.chrome.com/docs/web-platform/document-picture-in-picture
 */

type RequestWindowOptions = {
  width?: number
  height?: number
  /** Hides the "back to tab" button of the PiP window. */
  disallowReturnToOpener?: boolean
}

// Not in TypeScript's DOM library yet.
type DocumentPictureInPicture = {
  requestWindow: (options?: RequestWindowOptions) => Promise<Window>
}

const getApi = (): DocumentPictureInPicture | undefined =>
  (window as Window & { documentPictureInPicture?: DocumentPictureInPicture })
    .documentPictureInPicture

/** Whether this browser supports Document Picture-in-Picture. */
export const isPictureInPictureSupported = (): boolean => getApi() != null

/**
 * Copies the stylesheets and the root attributes (theme, lang) of the source
 * document, so the PiP document renders the same as the window page.
 * Both <style> (dev server) and <link rel="stylesheet"> (build) are cloned.
 */
function copyDocumentStyles(source: Document, target: Document) {
  source.head
    .querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')
    .forEach((node) => {
      target.head.appendChild(target.importNode(node, true))
    })
  for (const { name, value } of Array.from(source.documentElement.attributes)) {
    target.documentElement.setAttribute(name, value)
  }
}

/**
 * Opens a PiP window with the size of the current window's viewport and the
 * styles of the current document. Must be called from a user activation
 * (e.g. a click), which the API requires.
 * Opening it closes any other PiP window of the browser (only one can exist).
 */
export async function openPictureInPicture(
  size: { width: number; height: number },
  title: string,
): Promise<Window> {
  const api = getApi()
  if (api == null) {
    throw new Error("Document Picture-in-Picture is not supported")
  }
  const pip = await api.requestWindow({
    width: Math.round(size.width),
    height: Math.round(size.height),
    // The content returns to the window page when the PiP closes anyway.
    disallowReturnToOpener: true,
  })
  copyDocumentStyles(document, pip.document)
  pip.document.title = title
  return pip
}

/** Test-only exports. Do not use in production code. */
export const __test = {
  copyDocumentStyles,
}
