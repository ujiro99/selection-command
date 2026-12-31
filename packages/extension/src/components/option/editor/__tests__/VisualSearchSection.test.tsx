import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FormProvider, useForm } from "react-hook-form"
import { OPEN_MODE } from "@/const"
import { VisualSearchSection } from "../VisualSearchSection"

function Wrapper() {
  const form = useForm({
    defaultValues: {
      openMode: OPEN_MODE.VISUAL_SEARCH,
      visualSearchOption: {
        provider: "googleLens",
        openMode: OPEN_MODE.SIDE_PANEL,
      },
    },
  })
  return (
    <FormProvider {...form}>
      <VisualSearchSection form={form} />
    </FormProvider>
  )
}

describe("VisualSearchSection", () => {
  const containsMock = vi.fn()
  const requestMock = vi.fn()
  const removeMock = vi.fn()
  const addListenerMock = vi.fn()
  const removeListenerMock = vi.fn()

  beforeEach(() => {
    containsMock.mockReset().mockResolvedValue(false)
    requestMock.mockReset().mockResolvedValue(true)
    removeMock.mockReset().mockResolvedValue(true)
    addListenerMock.mockReset()
    removeListenerMock.mockReset()

    vi.stubGlobal("chrome", {
      permissions: {
        contains: containsMock,
        request: requestMock,
        remove: removeMock,
        onAdded: {
          addListener: addListenerMock,
          removeListener: removeListenerMock,
        },
        onRemoved: {
          addListener: addListenerMock,
          removeListener: removeListenerMock,
        },
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("renders provider selector and output destination toggle", async () => {
    render(<Wrapper />)
    expect(screen.getByText("Option_visualSearch_provider")).toBeInTheDocument()
    expect(
      screen.getByText("Option_visualSearch_provider_googleLens"),
    ).toBeInTheDocument()
    expect(screen.getByText("Option_visualSearch_openMode")).toBeInTheDocument()
    expect(
      screen.getByRole("radio", { name: "Option_openMode_sidePanel" }),
    ).toHaveAttribute("aria-checked", "true")
    await waitFor(() => {
      expect(
        screen.getByText("Option_visualSearch_capturePermission_notGranted"),
      ).toBeInTheDocument()
    })
  })

  it("enables and revokes optional <all_urls> permission on explicit button clicks", async () => {
    render(<Wrapper />)
    const enableBtn = await screen.findByRole("button", {
      name: "Option_visualSearch_capturePermission_enable",
    })
    await waitFor(() => expect(enableBtn).not.toBeDisabled())

    fireEvent.click(enableBtn)
    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith({ origins: ["<all_urls>"] })
      expect(
        screen.getByText("Option_visualSearch_capturePermission_granted"),
      ).toBeInTheDocument()
    })

    containsMock.mockResolvedValue(false)
    fireEvent.click(
      screen.getByRole("button", {
        name: "Option_visualSearch_capturePermission_revoke",
      }),
    )
    await waitFor(() => {
      expect(removeMock).toHaveBeenCalledWith({ origins: ["<all_urls>"] })
      expect(
        screen.getByText("Option_visualSearch_capturePermission_notGranted"),
      ).toBeInTheDocument()
    })
  })

  it("shows denial message when user declines the permission prompt", async () => {
    requestMock.mockResolvedValueOnce(false)
    render(<Wrapper />)
    const enableBtn = await screen.findByRole("button", {
      name: "Option_visualSearch_capturePermission_enable",
    })
    await waitFor(() => expect(enableBtn).not.toBeDisabled())

    fireEvent.click(enableBtn)
    await waitFor(() => {
      expect(
        screen.getByText("Option_visualSearch_capturePermission_denied"),
      ).toBeInTheDocument()
      expect(
        screen.getByText("Option_visualSearch_capturePermission_notGranted"),
      ).toBeInTheDocument()
    })
  })
})
