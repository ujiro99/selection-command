import React from "react"
import { render } from "@testing-library/react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { Option } from "../Option"
import { startOptionScreenTracking } from "@/services/optionScreenAnalytics"
import { scrollToSelector } from "@/lib/utils"

vi.mock("@/services/settings/settings", () => ({
  Settings: {
    addChangedListener: vi.fn(),
    removeChangedListener: vi.fn(),
  },
}))

vi.mock("@/components/Popup", () => ({ Popup: () => null }))
vi.mock("@/components/option/TableOfContents", () => ({
  TableOfContents: () => null,
}))
vi.mock("@/components/option/ImportExport", () => ({
  ImportExport: () => null,
}))
vi.mock("@/components/option/UserSupport", () => ({ UserSupport: () => null }))
vi.mock("@/components/option/DeveloperSupport", () => ({
  DeveloperSupport: () => null,
}))
vi.mock("@/components/option/HubBanner", () => ({ HubBanner: () => null }))
vi.mock("@/components/option/HubUserInfo", () => ({ HubUserInfo: () => null }))
vi.mock("@/components/option/SettingForm", () => ({ SettingForm: () => null }))
vi.mock("@/components/option/StorageUsage", () => ({ default: () => null }))

vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  scrollToSelector: vi.fn(),
}))

vi.mock("@/services/optionScreenAnalytics", () => ({
  startOptionScreenTracking: vi.fn().mockResolvedValue(undefined),
  noteTocClick: vi.fn(),
}))

const mockStartTracking = vi.mocked(startOptionScreenTracking)

describe("Option: option page analytics", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("OPT-01: starts tracking the page exactly once on mount", () => {
    render(<Option />)

    expect(mockStartTracking).toHaveBeenCalledTimes(1)
  })

  it("OPT-02: still starts tracking only once under StrictMode's double effect invocation", () => {
    render(
      <React.StrictMode>
        <Option />
      </React.StrictMode>,
    )

    expect(mockStartTracking).toHaveBeenCalledTimes(1)
  })
})

describe("Option: scroll to the section in the URL hash", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    window.location.hash = "#commands"
  })

  afterEach(() => {
    vi.useRealTimers()
    window.location.hash = ""
  })

  it("OPT-03: scrolls to the section shortly after mount", () => {
    render(<Option />)

    vi.advanceTimersByTime(50)

    expect(scrollToSelector).toHaveBeenCalledTimes(1)
    expect(scrollToSelector).toHaveBeenCalledWith("#commands")
  })

  it("OPT-04: does not scroll once unmounted", () => {
    const { unmount } = render(<Option />)

    unmount()
    vi.advanceTimersByTime(50)

    expect(scrollToSelector).not.toHaveBeenCalled()
  })
})
