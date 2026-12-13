import { describe, it, expect } from "vitest"
import {
  getOnboardingAiPromptCommand,
  ONBOARDING_AI_PROMPT_COMMAND_ID,
} from "../onboardingCommand"

describe("getOnboardingAiPromptCommand", () => {
  it("OC-01: resolves the exact locale", () => {
    const cmd = getOnboardingAiPromptCommand("ja")
    expect(cmd.id).toBe(ONBOARDING_AI_PROMPT_COMMAND_ID)
    expect(cmd.title).toBe("AIで実行")
    expect(cmd.parentFolderId).toBeUndefined()
  })

  it("OC-02: resolves a regional locale by its language prefix", () => {
    expect(getOnboardingAiPromptCommand("zh-CN").title).toBe("用AI执行")
    expect(getOnboardingAiPromptCommand("pt_BR").title).toBe("Executar com IA")
    expect(getOnboardingAiPromptCommand("pt-PT").title).toBe("Executar com IA")
  })

  it("OC-03: falls back to English for unknown or missing locales", () => {
    expect(getOnboardingAiPromptCommand("sv").title).toBe("Run with AI")
    expect(getOnboardingAiPromptCommand(undefined).title).toBe("Run with AI")
  })
})
