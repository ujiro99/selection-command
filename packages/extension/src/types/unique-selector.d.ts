declare module "@cypress/unique-selector/lib/index.js" {
  type Options = {
    selectorTypes?: string[]
    /** Return false to reject a name or value. */
    filter?: (type: string, key: string, value: string) => boolean
  }
  export default function unique(
    element: Element,
    options?: Options,
  ): string | null
}
