import type { VisualSearchProviderId } from "./providerIds"

/**
 * Input capability supported by a command. Existing text-based commands
 * default to "text"; visual search commands operate on captured "region" blobs.
 */
export type CommandInputMode = "text" | "region"

/**
 * Adapter interface for visual search backends.
 * Implementations accept a cropped image Blob and return the result URL to open.
 */
export interface VisualSearchProvider {
  readonly id: VisualSearchProviderId
  searchByBlob(blob: Blob): Promise<string>
}
