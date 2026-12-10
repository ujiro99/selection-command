import { expect, vi } from "vitest"

// Returns the paste event dispatched once on the element, whose dispatchEvent
// is a mock.
export function pastedEvent(element: HTMLElement): ClipboardEvent {
  const dispatch = vi.mocked(element.dispatchEvent)
  expect(dispatch).toHaveBeenCalledTimes(1)
  const event = dispatch.mock.calls[0][0] as ClipboardEvent
  expect(event.type).toBe("paste")
  return event
}

// Returns the file pasted into the element with a paste event.
export function pastedFile(element: HTMLElement): File {
  return pastedEvent(element).clipboardData!.files[0]
}
