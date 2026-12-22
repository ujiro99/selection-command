declare module "@cypress/unique-selector/lib/index.js" {
  type Options = {
    selectorTypes?: string[]
    /** Return false to reject a name or value. */
    filter?: (type: string, key: string, value: string) => boolean
    /**
     * Filled with the part of each element the library walks through, from
     * the element up (checked with version 2.2.1).
     */
    selectorCache?: Map<Element, string>
  }
  export default function unique(
    element: Element,
    options?: Options,
  ): string | null
}
