import { describe, it, expect, vi, afterEach } from "vitest"
import {
  isPictureInPictureSupported,
  openPictureInPicture,
  __test,
} from "../pictureInPicture"

const { copyDocumentStyles } = __test

const newDocument = () => document.implementation.createHTMLDocument("pip")

type PipWindow = Window & { documentPictureInPicture?: unknown }

describe("copyDocumentStyles", () => {
  it("HC-PIP-01: copies stylesheets and root attributes", () => {
    const source = newDocument()
    source.head.innerHTML =
      '<style>body{color:red}</style><link rel="stylesheet" href="/a.css"><script src="/x.js"></script>'
    source.documentElement.setAttribute("data-sc-theme", "dark")
    source.documentElement.lang = "ja"
    const target = newDocument()

    copyDocumentStyles(source, target)

    expect(target.head.querySelector("style")?.textContent).toBe(
      "body{color:red}",
    )
    expect(
      target.head.querySelector('link[rel="stylesheet"]')?.getAttribute("href"),
    ).toBe("/a.css")
    expect(target.head.querySelector("script")).toBeNull()
    expect(target.documentElement.getAttribute("data-sc-theme")).toBe("dark")
    expect(target.documentElement.lang).toBe("ja")
  })
})

describe("openPictureInPicture", () => {
  afterEach(() => {
    delete (window as PipWindow).documentPictureInPicture
  })

  it("HC-PIP-02: reports no support when the API is missing", () => {
    expect(isPictureInPictureSupported()).toBe(false)
  })

  it("HC-PIP-03: requests a window of the given size with the styles and title", async () => {
    const pipDocument = newDocument()
    const requestWindow = vi.fn(async () => ({ document: pipDocument }))
    ;(window as PipWindow).documentPictureInPicture = { requestWindow }
    const style = document.createElement("style")
    style.textContent = ".x{}"
    document.head.appendChild(style)

    const pip = await openPictureInPicture(
      { width: 420.4, height: 319.6 },
      "Translate",
    )

    expect(isPictureInPictureSupported()).toBe(true)
    expect(requestWindow).toHaveBeenCalledWith({
      width: 420,
      height: 320,
      disallowReturnToOpener: true,
    })
    expect(pip.document.title).toBe("Translate")
    expect(pipDocument.head.querySelector("style")?.textContent).toBe(".x{}")
    style.remove()
  })

  it("HC-PIP-04: throws when the API is missing", async () => {
    await expect(
      openPictureInPicture({ width: 1, height: 1 }, "t"),
    ).rejects.toThrow()
  })
})
