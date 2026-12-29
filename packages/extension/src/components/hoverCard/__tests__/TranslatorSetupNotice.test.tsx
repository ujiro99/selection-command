import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { TranslatorSetupNotice } from "../TranslatorSetupNotice"
import { Ipc, ServiceWorkerCommand } from "@/services/ipc"

describe("TranslatorSetupNotice", () => {
  it("HCP-12: AI がオフなら、オンにするよう案内する", () => {
    render(<TranslatorSetupNotice setup="enableAi" />)
    expect(
      screen.getByText("HoverCard_operaSetup_enableAi"),
    ).toBeInTheDocument()
  })

  it("HCP-13: モデルがないなら、ダウンロードを案内する", () => {
    render(<TranslatorSetupNotice setup="downloadModel" />)
    expect(
      screen.getByText("HoverCard_operaSetup_downloadModel"),
    ).toBeInTheDocument()
  })

  it("HCP-14: ボタンで Opera AI の設定を開く", () => {
    const send = vi.spyOn(Ipc, "send").mockResolvedValue(undefined)
    render(<TranslatorSetupNotice setup="enableAi" />)
    fireEvent.click(
      screen.getByRole("button", { name: "HoverCard_openOperaAiSettings" }),
    )
    expect(send).toHaveBeenCalledWith(ServiceWorkerCommand.openOperaAiSettings)
    send.mockRestore()
  })
})
