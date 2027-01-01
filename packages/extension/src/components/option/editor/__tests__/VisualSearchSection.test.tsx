import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FormProvider, useForm } from "react-hook-form"
import { OPEN_MODE } from "@/const"
import { VISUAL_SEARCH_DEFAULT_ICON_URL } from "@/types/schema"
import { VisualSearchSection } from "../VisualSearchSection"

function Wrapper({
  title = "Google Lens",
  iconUrl = VISUAL_SEARCH_DEFAULT_ICON_URL,
  onFormReady,
}: {
  title?: string
  iconUrl?: string
  onFormReady?: (form: any) => void
} = {}) {
  const form = useForm({
    defaultValues: {
      title,
      iconUrl,
      openMode: OPEN_MODE.VISUAL_SEARCH,
      visualSearchOption: {
        provider: "googleLens",
        openMode: OPEN_MODE.SIDE_PANEL,
      },
    },
  })
  onFormReady?.(form)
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

  it("updates default title and icon when switching provider, and preserves custom values", async () => {
    let formRef: any
    render(<Wrapper onFormReady={(f) => (formRef = f)} />)

    act(() => {
      formRef.setValue("visualSearchOption.provider", "yandexImages")
    })
    await waitFor(() => {
      expect(formRef.getValues("title")).toBe("Yandex Images")
      expect(formRef.getValues("iconUrl")).toBe("https://yandex.com/favicon.ico")
    })

    act(() => {
      formRef.setValue("visualSearchOption.provider", "bingVisualSearch")
    })
    await waitFor(() => {
      expect(formRef.getValues("title")).toBe("Bing Visual Search")
      expect(formRef.getValues("iconUrl")).toBe("https://www.bing.com/favicon.ico")
    })

    // Custom title and custom icon must survive provider switching.
    act(() => {
      formRef.setValue("title", "My Custom Search")
      formRef.setValue("iconUrl", "https://custom.example/icon.png")
      formRef.setValue("visualSearchOption.provider", "googleLens")
    })
    await waitFor(() => {
      expect(formRef.getValues("title")).toBe("My Custom Search")
      expect(formRef.getValues("iconUrl")).toBe("https://custom.example/icon.png")
    })
  })
})
