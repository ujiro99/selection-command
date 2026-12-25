import { render, screen, waitFor, fireEvent, act } from "@testing-library/react"
import { describe, it, expect, vi, beforeEach } from "vitest"
import { PrivacySection } from "../PrivacySection"
import { Storage, STORAGE_KEY } from "@/services/storage"

vi.mock("@/services/i18n", () => ({
  t: vi.fn((key: string) => key),
}))

vi.mock("@/services/hubShare", () => ({
  getHubLocale: () => "ja",
}))

vi.mock("@/services/storage", () => ({
  Storage: {
    get: vi.fn(),
    set: vi.fn(),
    addListener: vi.fn(),
  },
  STORAGE_KEY: { USER: 0, PRIVACY: 6 },
}))

const mockStorage = vi.mocked(Storage)

// The switch named by the label of the given choice.
const getSwitch = (key: string) =>
  screen.getByRole("switch", { name: `Option_${key}` })

describe("PrivacySection", () => {
  let removeListener: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    removeListener = vi.fn()
    mockStorage.addListener.mockReturnValue(removeListener)
    mockStorage.set.mockResolvedValue(true)
  })

  it("PS-01: shows the saved choices, counting missing ones as allowed", async () => {
    mockStorage.get.mockResolvedValue({ analyticsEnabled: false })

    render(<PrivacySection />)

    await waitFor(() => expect(getSwitch("analyticsEnabled")).not.toBeChecked())
    expect(mockStorage.get).toHaveBeenCalledWith(STORAGE_KEY.PRIVACY)
    expect(getSwitch("commandCountEnabled")).toBeChecked()
    expect(getSwitch("errorReportEnabled")).toBeChecked()
  })

  it("PS-02: saves the choices under the privacy key when toggled", async () => {
    mockStorage.get.mockResolvedValue({})
    render(<PrivacySection />)
    await waitFor(() => expect(mockStorage.get).toHaveBeenCalled())

    fireEvent.click(getSwitch("errorReportEnabled"))

    expect(mockStorage.set).toHaveBeenCalledWith(STORAGE_KEY.PRIVACY, {
      analyticsEnabled: true,
      commandCountEnabled: true,
      errorReportEnabled: false,
    })
  })

  it("PS-03: loading the choices saves nothing", async () => {
    mockStorage.get.mockResolvedValue({ analyticsEnabled: false })
    render(<PrivacySection />)

    await waitFor(() => expect(getSwitch("analyticsEnabled")).not.toBeChecked())
    expect(mockStorage.set).not.toHaveBeenCalled()
  })

  it("PS-04: follows changes made elsewhere and stops on unmount", async () => {
    mockStorage.get.mockResolvedValue({})
    const { unmount } = render(<PrivacySection />)
    await waitFor(() => expect(mockStorage.addListener).toHaveBeenCalled())
    const [key, listener] = mockStorage.addListener.mock.calls[0]
    expect(key).toBe(STORAGE_KEY.PRIVACY)

    act(() => listener({ commandCountEnabled: false }, {}))

    await waitFor(() =>
      expect(getSwitch("commandCountEnabled")).not.toBeChecked(),
    )
    expect(mockStorage.set).not.toHaveBeenCalled()

    unmount()
    expect(removeListener).toHaveBeenCalled()
  })

  it("PS-06: reports each save, not the loading", async () => {
    mockStorage.get.mockResolvedValue({ analyticsEnabled: false })
    const onSave = vi.fn()
    render(<PrivacySection onSave={onSave} />)
    await waitFor(() => expect(getSwitch("analyticsEnabled")).not.toBeChecked())
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.click(getSwitch("analyticsEnabled"))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toBeInstanceOf(Promise)
  })

  it("PS-07: a failed save is reported without rejecting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mockStorage.get.mockResolvedValue({})
    mockStorage.set.mockRejectedValue(new Error("quota"))
    const onSave = vi.fn()
    render(<PrivacySection onSave={onSave} />)
    await waitFor(() => expect(mockStorage.get).toHaveBeenCalled())

    fireEvent.click(getSwitch("analyticsEnabled"))

    await expect(onSave.mock.calls[0][0]).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalled()
  })

  it("PS-05: links to the privacy policy in the Hub locale", () => {
    mockStorage.get.mockResolvedValue({})
    render(<PrivacySection />)

    expect(
      screen.getByRole("link", { name: /Option_privacy_policy_link/ }),
    ).toHaveAttribute("href", expect.stringMatching(/\/ja\/privacy$/))
  })
})
