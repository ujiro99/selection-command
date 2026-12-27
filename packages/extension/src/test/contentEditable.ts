// jsdom implements neither isContentEditable nor innerText. Emulates both
// from the contenteditable attributes and the text content, and returns a
// function that removes them again.
export function emulateContentEditable(): () => void {
  const proto = HTMLElement.prototype
  Object.defineProperty(proto, "isContentEditable", {
    configurable: true,
    get(this: HTMLElement) {
      const owner = this.closest("[contenteditable]")
      return owner != null && owner.getAttribute("contenteditable") !== "false"
    },
  })
  const innerText = Object.getOwnPropertyDescriptor(proto, "innerText")
  Object.defineProperty(proto, "innerText", {
    configurable: true,
    get(this: HTMLElement) {
      const children = [...this.children]
      return children.length > 0 &&
        children.every((child) => child.localName === "p")
        ? children.map((p) => p.textContent).join("\n")
        : (this.textContent ?? "")
    },
    set(this: HTMLElement, value: string) {
      this.textContent = value
    },
  })
  return () => {
    delete (proto as { isContentEditable?: boolean }).isContentEditable
    if (innerText) {
      Object.defineProperty(proto, "innerText", innerText)
    } else {
      delete (proto as { innerText?: string }).innerText
    }
  }
}
