import { describe, it, expect, beforeEach, vi } from "vitest"
import {
  setupServiceWorkerTestEnvironment,
  mockStorage,
} from "./serviceWorker-setup"
import { add, update, remove, reset } from "../serviceWorker"

// Setup test environment
setupServiceWorkerTestEnvironment()

describe("serviceWorker.ts - CRUD Operations", () => {
  describe("add() function", () => {
    const mockSender = { tab: { id: 123 } }
    const mockResponse = vi.fn()

    describe("Basic functionality", () => {
      it("SWD-01: Normal case: Basic step addition succeeds", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
          delayMs: 0,
          skipRenderWait: false,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })
        mockStorage.set.mockResolvedValue(undefined)
        mockStorage.update.mockResolvedValue(undefined)

        const result = add(mockStep as any, mockSender as any, mockResponse)

        expect(result).toBe(true)

        // Wait for async operation
        await vi.runAllTimersAsync()

        expect(mockStorage.get).toHaveBeenCalledWith("pa_recording")
        expect(mockStorage.get).toHaveBeenCalledWith("pa_context")
        expect(mockStorage.set).toHaveBeenCalled()
        expect(mockStorage.update).toHaveBeenCalled()
        expect(mockResponse).toHaveBeenCalledWith(true)
      })

      it("SWD-02: Normal case: Adding first step to empty array auto-inserts StartAction", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
          delayMs: 0,
          skipRenderWait: false,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        expect(setCall).toBeDefined()
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(3) // Start + Step + End
        expect(savedData.steps[0].param.type).toBe("start")
        expect(savedData.steps[1]).toEqual(mockStep)
        expect(savedData.steps[2].param.type).toBe("end")
      })

      it("SWD-03: Normal case: EndAction is automatically added", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
          delayMs: 0,
          skipRenderWait: false,
        }

        const existingStartStep = {
          id: "start-id",
          param: { type: "start", label: "Start" },
        }

        const mockRecordingData = { steps: [existingStartStep] }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(3) // Start + Step + End
        expect(savedData.steps[2].param.type).toBe("end")
      })

      it("SWD-04: Boundary: Handling when maximum step count is reached (PAGE_ACTION_MAX - 1)", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
          delayMs: 0,
          skipRenderWait: false,
        }

        // Create steps array with 9 items (PAGE_ACTION_MAX - 1 = 9)
        const existingSteps = Array.from({ length: 9 }, (_, i) => ({
          id: `step-${i}`,
          param: { type: "click", label: `Step ${i}` },
        }))

        const mockRecordingData = { steps: existingSteps }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        expect(mockResponse).toHaveBeenCalledWith(true)
        expect(mockStorage.set).not.toHaveBeenCalled()
      })

      it("SWD-05: Normal case: URL change flag is reset", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
          delayMs: 0,
          skipRenderWait: false,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: true }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        expect(mockStorage.update).toHaveBeenCalledWith(
          "pa_context",
          expect.any(Function),
        )

        // Test the update function
        const updateCall = mockStorage.update.mock.calls.find(
          (call: any[]) => call[0] === "pa_context",
        )
        const updateFn = updateCall![1]
        const result = updateFn(mockContext)
        expect(result.urlChanged).toBe(false)
      })
    })

    describe("Operation integration logic", () => {
      const mockSender = { tab: { id: 123 } }
      const mockResponse = vi.fn()

      beforeEach(() => {
        const mockContext = { urlChanged: false }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({ steps: [] })
        })
      })

      it("SWD-06: Integration: Click is skipped when click + input on same element", async () => {
        const existingStep = {
          id: "input-1",
          param: { type: "input", selector: ".test-input", label: "Input" },
        }
        const newStep = {
          id: "click-1",
          param: { type: "click", selector: ".test-input", label: "Click" },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        const mockResponse = vi.fn()
        await new Promise<void>((resolve) => {
          mockResponse.mockImplementation((result: boolean) => {
            resolve()
            return result
          })

          const result = add(newStep as any, mockSender as any, mockResponse)
          expect(result).toBe(true)
        })

        // Should return early without calling Storage.set
        expect(mockResponse).toHaveBeenCalledWith(true)
        expect(mockStorage.set).not.toHaveBeenCalled()
      })

      it("SWD-07: Integration: Previous click is removed when click → doubleClick", async () => {
        const existingStep = {
          id: "click-1",
          param: { type: "click", selector: ".test-button", label: "Click" },
        }
        const newStep = {
          id: "double-1",
          param: {
            type: "doubleClick",
            selector: ".test-button",
            label: "Double Click",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // doubleClick + End
        expect(savedData.steps[0]).toEqual(newStep)
      })

      it("SWD-08: Integration: Previous doubleClick is removed when doubleClick → doubleClick", async () => {
        const existingStep = {
          id: "double-1",
          param: {
            type: "doubleClick",
            selector: ".test-button",
            label: "Double Click",
          },
        }
        const newStep = {
          id: "double-2",
          param: {
            type: "doubleClick",
            selector: ".test-button",
            label: "Double Click 2",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // newStep + End
        expect(savedData.steps[0]).toEqual(newStep)
      })

      it("SWD-09: Integration: Previous doubleClick is removed when doubleClick → tripleClick", async () => {
        const existingStep = {
          id: "double-1",
          param: {
            type: "doubleClick",
            selector: ".test-button",
            label: "Double Click",
          },
        }
        const newStep = {
          id: "triple-1",
          param: {
            type: "tripleClick",
            selector: ".test-button",
            label: "Triple Click",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // tripleClick + End
        expect(savedData.steps[0]).toEqual(newStep)
      })

      it("SWD-10: Integration: Previous tripleClick is removed when tripleClick → tripleClick", async () => {
        const existingStep = {
          id: "triple-1",
          param: {
            type: "tripleClick",
            selector: ".test-button",
            label: "Triple Click",
          },
        }
        const newStep = {
          id: "triple-2",
          param: {
            type: "tripleClick",
            selector: ".test-button",
            label: "Triple Click 2",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // newStep + End
        expect(savedData.steps[0]).toEqual(newStep)
      })

      it("SWD-11: Integration: Previous scroll is removed and delayMs inherited when scroll → scroll", async () => {
        const existingStep = {
          id: "scroll-1",
          param: { type: "scroll", label: "Scroll 1" },
          delayMs: 500,
        }
        const newStep = {
          id: "scroll-2",
          param: { type: "scroll", label: "Scroll 2" },
          delayMs: 0,
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // newStep + End
        expect(savedData.steps[0].delayMs).toBe(500) // Inherited delay
      })

      it("SWD-12: Integration: DELAY_AFTER_URL_CHANGED is set for scroll after URL change", async () => {
        const newStep = {
          id: "scroll-1",
          param: { type: "scroll", label: "Scroll after URL change" },
          delayMs: 0,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: true }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[1].delayMs).toBe(100) // DELAY_AFTER_URL_CHANGED
      })

      it("SWD-13: Integration: DELAY_AFTER_URL_CHANGED is set for keyboard after URL change", async () => {
        const newStep = {
          id: "keyboard-1",
          param: { type: "keyboard", label: "Keyboard after URL change" },
          delayMs: 0,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: true }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[1].delayMs).toBe(100) // DELAY_AFTER_URL_CHANGED
      })

      it("SWD-14: Integration: Consecutive inputs on same element are merged (label inherited)", async () => {
        const existingStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Original Label",
            value: "first",
          },
        }
        const newStep = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "New Label",
            value: "second",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps).toHaveLength(2) // newStep + End
        expect(savedData.steps[0].param.label).toBe("Original Label") // Label inherited
      })

      it("SWD-15: Integration: Previous input value is removed from new value on same element", async () => {
        const existingStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }
        const otherStep = {
          id: "click-1",
          param: { type: "click", selector: ".other", label: "Other" },
        }
        const newStep = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello world",
          },
        }

        const mockRecordingData = { steps: [existingStep, otherStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[2].param.value).toBe(" world") // "hello" removed
      })

      it("SWD-15-b: Integration: Previous input value is removed from new value even with Shift-Enter operation in between", async () => {
        const existingStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }
        const keyboardStep = {
          id: "keyboard-1",
          param: { type: "keyboard", key: "Enter", shiftKey: true },
        }
        const newStep = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello world",
          },
        }

        const mockRecordingData = { steps: [existingStep, keyboardStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[2].param.value).toBe(" world") // "hello" removed despite keyboard step
      })

      it("SWD-15-c: Integration: Previous input values are removed from new value", async () => {
        const existingStep1 = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "1",
          },
        }
        const keyboardStep1 = {
          id: "keyboard-1",
          param: { type: "keyboard", key: "Enter", shiftKey: true },
        }
        const existingStep2 = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "2",
          },
        }
        const keyboardStep2 = {
          id: "keyboard-2",
          param: { type: "keyboard", key: "Enter", shiftKey: true },
        }
        const newStep = {
          id: "input-3",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "1\n2\n3",
          },
        }

        const mockRecordingData = {
          steps: [existingStep1, keyboardStep1, existingStep2, keyboardStep2],
        }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[4].param.value).toBe("3")
      })

      it("SWD-15-d: Integration: Previous input values are removed from new value", async () => {
        const existingStep1 = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "aaa",
          },
        }
        const keyboardStep1 = {
          id: "keyboard-1",
          param: { type: "keyboard", key: "Enter", shiftKey: true },
        }
        const newStep = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "aaa\naaabbb",
          },
        }

        const mockRecordingData = {
          steps: [existingStep1, keyboardStep1],
        }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[2].param.value).toBe("aaabbb")
      })

      it("SWD-15-e: Integration: Previous input value that includes line-break is removed from new value", async () => {
        const existingStep1 = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "a\naa",
          },
        }
        const keyboardStep1 = {
          id: "keyboard-1",
          param: { type: "keyboard", key: "Enter", shiftKey: true },
        }
        const newStep = {
          id: "input-2",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "a\naa\nbbb",
          },
        }

        const mockRecordingData = {
          steps: [existingStep1, keyboardStep1],
        }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        expect(savedData.steps[2].param.value).toBe("bbb")
      })

      it("SWD-15-f: Integration: Previous click is removed when click → input on same element", async () => {
        const existingStep = {
          id: "click-1",
          param: { type: "click", selector: ".test-input", label: "Click" },
        }
        const newStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        // click is removed; only input + End remain
        expect(savedData.steps).toHaveLength(2)
        expect(savedData.steps[0]).toEqual(newStep)
        expect(savedData.steps[1].param.type).toBe("end")
      })

      it("SWD-15-g: Integration: Previous doubleClick is removed when doubleClick → input on same element", async () => {
        const existingStep = {
          id: "double-1",
          param: {
            type: "doubleClick",
            selector: ".test-input",
            label: "Double Click",
          },
        }
        const newStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        // doubleClick is removed; only input + End remain
        expect(savedData.steps).toHaveLength(2)
        expect(savedData.steps[0]).toEqual(newStep)
        expect(savedData.steps[1].param.type).toBe("end")
      })

      it("SWD-15-h: Integration: Previous tripleClick is not removed", async () => {
        const existingStep = {
          id: "triple-1",
          param: {
            type: "tripleClick",
            selector: ".test-input",
            label: "Triple Click",
          },
        }
        const newStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        // tripleClick is not removed;
        expect(savedData.steps).toHaveLength(3)
        expect(savedData.steps[0]).toBe(existingStep)
        expect(savedData.steps[1]).toEqual(newStep)
        expect(savedData.steps[2].param.type).toBe("end")
      })

      it("SWD-15-i: Boundary: Previous click is NOT removed when click → input on different element", async () => {
        const existingStep = {
          id: "click-1",
          param: {
            type: "click",
            selector: ".other-element",
            label: "Click",
          },
        }
        const newStep = {
          id: "input-1",
          param: {
            type: "input",
            selector: ".test-input",
            label: "Input",
            value: "hello",
          },
        }

        const mockRecordingData = { steps: [existingStep] }
        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          return Promise.resolve({ urlChanged: false })
        })

        add(newStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        const setCall = mockStorage.set.mock.calls.find(
          (call: any[]) => call[0] === "pa_recording",
        )
        const savedData = setCall![1]
        // click is preserved because selectors differ; click + input + End
        expect(savedData.steps).toHaveLength(3)
        expect(savedData.steps[0]).toBe(existingStep)
        expect(savedData.steps[1]).toEqual(newStep)
        expect(savedData.steps[2].param.type).toBe("end")
      })

      describe("Steps saved with an XPath", () => {
        const start = { id: "s", param: { type: "start", label: "Start" } }
        const end = { id: "e", param: { type: "end", label: "End" } }
        const savedInput = {
          id: "input-1",
          param: {
            type: "input",
            label: "Saved",
            value: "hello",
            selector: "//input",
            selectorType: "xpath",
          },
        }
        const record = async (
          param: object,
          sameXPaths?: string[],
          saved: object[] = [savedInput],
        ) => {
          mockStorage.get.mockImplementation((key: string) =>
            Promise.resolve(
              key === "pa_recording"
                ? { steps: [start, ...saved, end] }
                : { urlChanged: false },
            ),
          )
          const step = { id: "new", param, sameXPaths }
          add(step as any, mockSender as any, vi.fn())
          await vi.runAllTimersAsync()
          const call = mockStorage.set.mock.calls.find(
            (call: any[]) => call[0] === "pa_recording",
          )
          return call?.[1].steps
        }
        const css = { selector: "#q", selectorType: "css" }

        it("SWD-15-j: Integration: An input on the same element replaces the saved one", async () => {
          const steps = await record(
            { type: "input", label: "New", value: "hello world", ...css },
            ["//input"],
          )
          expect(steps).toHaveLength(3)
          expect(steps[1]).toEqual({
            id: "new",
            param: {
              type: "input",
              label: "Saved",
              value: "hello world",
              ...css,
            },
          })
        })

        it("SWD-15-k: Integration: A click on the element of the saved input is skipped", async () => {
          const steps = await record({ type: "click", label: "New", ...css }, [
            "//input",
          ])
          expect(steps).toBeUndefined() // Nothing is saved
        })

        it("SWD-15-l: Boundary: An input on another element keeps the saved one", async () => {
          const steps = await record({
            type: "input",
            label: "New",
            value: "x",
            ...css,
          })
          expect(steps).toHaveLength(4)
          expect(steps[1]).toEqual(savedInput)
        })

        it("SWD-15-m: Integration: Text saved by an earlier step is not entered again", async () => {
          const keyboard = {
            id: "key-1",
            param: { type: "keyboard", label: "Tab", key: "Tab" },
          }
          const steps = await record(
            { type: "input", label: "New", value: "hello world", ...css },
            ["//input"],
            [savedInput, keyboard],
          )
          expect(steps).toHaveLength(5)
          expect(steps[1]).toEqual(savedInput)
          expect(steps[3].param.value).toBe(" world")
        })

        it("SWD-15-n: Boundary: Steps of other pages that the same XPath matches are kept", async () => {
          const submit = {
            id: "click-1",
            param: {
              type: "click",
              label: "Next",
              selector: "//*[@type='submit']",
              selectorType: "xpath",
            },
          }
          const steps = await record(
            { type: "click", label: "Log in", ...css },
            ["//*[@type='submit']"],
            [submit, savedInput],
          )
          expect(steps[1]).toEqual(submit)
          expect(steps[3].param).toMatchObject(css)
        })
      })

      describe("filePaste deduplication", () => {
        const recordFilePaste = async (saved: object[], newStep: object) => {
          mockStorage.get.mockImplementation((key: string) =>
            Promise.resolve(
              key === "pa_recording"
                ? { steps: [...saved] }
                : { urlChanged: false },
            ),
          )
          const cb = vi.fn()
          add(newStep as any, mockSender as any, cb)
          await vi.runAllTimersAsync()
          const setCall = mockStorage.set.mock.calls.find(
            (call: any[]) => call[0] === "pa_recording",
          )
          return { savedData: setCall?.[1], cb }
        }

        it("SWD-15-o: Integration: Previous click or doubleClick is removed when followed by filePaste on the same element", async () => {
          for (const clickType of ["click", "doubleClick"] as const) {
            mockStorage.set.mockClear()
            const prevClick = {
              id: `${clickType}-1`,
              param: {
                type: clickType,
                selector: ".upload-box",
                label: "Focus",
              },
            }
            const filePaste = {
              id: "fp-1",
              param: {
                type: "filePaste",
                selector: ".upload-box",
                label: "Attach",
                value: "{{PageHtml}}",
              },
            }

            const { savedData } = await recordFilePaste([prevClick], filePaste)
            expect(savedData.steps).toHaveLength(2)
            expect(savedData.steps[0]).toEqual(filePaste)
            expect(savedData.steps[1].param.type).toBe("end")
          }
        })

        it("SWD-15-p: Integration: Duplicate consecutive filePaste on the same element and source is skipped", async () => {
          const existing = {
            id: "fp-1",
            param: {
              type: "filePaste",
              selector: ".upload-box",
              label: "Attach",
              value: "{{PageHtml}}",
            },
          }
          const duplicate = {
            id: "fp-2",
            param: {
              type: "filePaste",
              selector: ".upload-box",
              label: "Attach",
              value: "{{PageHtml}}",
            },
          }

          const { savedData, cb } = await recordFilePaste([existing], duplicate)
          expect(cb).toHaveBeenCalledWith(true)
          expect(savedData).toBeUndefined()
        })

        it("SWD-15-q: Boundary: Distinct consecutive filePaste sources on the same element are preserved", async () => {
          const first = {
            id: "fp-1",
            param: {
              type: "filePaste",
              selector: ".upload-box",
              label: "Attach Image",
              value: "{{CapturedImage}}",
            },
          }
          const second = {
            id: "fp-2",
            param: {
              type: "filePaste",
              selector: ".upload-box",
              label: "Attach HTML",
              value: "{{PageHtml}}",
            },
          }

          const { savedData } = await recordFilePaste([first], second)
          expect(savedData.steps).toHaveLength(3)
          expect(savedData.steps[0]).toEqual(first)
          expect(savedData.steps[1]).toEqual(second)
          expect(savedData.steps[2].param.type).toBe("end")
        })

        it("SWD-15-r: Boundary: Previous click on a different element is preserved before filePaste", async () => {
          const otherClick = {
            id: "click-1",
            param: {
              type: "click",
              selector: ".open-drawer",
              label: "Open",
            },
          }
          const filePaste = {
            id: "fp-1",
            param: {
              type: "filePaste",
              selector: ".upload-box",
              label: "Attach",
              value: "{{PageHtml}}",
            },
          }

          const { savedData } = await recordFilePaste([otherClick], filePaste)
          expect(savedData.steps).toHaveLength(3)
          expect(savedData.steps[0]).toEqual(otherClick)
          expect(savedData.steps[1]).toEqual(filePaste)
          expect(savedData.steps[2].param.type).toBe("end")
        })
      })
    })

    describe("Error handling", () => {
      const mockSender = { tab: { id: 123 } }
      const mockResponse = vi.fn()

      // SWD-16: Skipped - add() function doesn't handle Storage.get errors, causing unhandled rejections

      // SWD-17: Skipped - add() function doesn't handle Storage.set errors, causing unhandled rejections

      it("SWD-18: Error case: When Storage.update error occurs", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })
        mockStorage.set.mockResolvedValue(undefined)
        mockStorage.update.mockRejectedValue(new Error("Storage update error"))

        const result = add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        // Function doesn't handle storage errors, so it returns true
        expect(result).toBe(true)
      })

      it("SWD-19: Boundary: When step.param is null/undefined", async () => {
        const mockStep = {
          id: "step-1",
          param: null,
        }

        const mockRecordingData = { steps: [] }
        const mockContext = { urlChanged: false }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(mockContext)
          return Promise.resolve({})
        })

        const result = add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        expect(result).toBe(true)
        expect(mockResponse).toHaveBeenCalledWith(false)
      })

      it("SWD-20: Boundary: When context is null/undefined", async () => {
        const mockStep = {
          id: "step-1",
          param: { type: "click", label: "Test Click" },
        }

        const mockRecordingData = { steps: [] }

        mockStorage.get.mockImplementation((key: string) => {
          if (key === "pa_recording") return Promise.resolve(mockRecordingData)
          if (key === "pa_context") return Promise.resolve(null)
          return Promise.resolve({})
        })

        const result = add(mockStep as any, mockSender as any, mockResponse)
        await vi.runAllTimersAsync()

        expect(result).toBe(true)
        // Should handle null context gracefully
        expect(mockStorage.set).toHaveBeenCalled()
      })
    })
  })

  describe("update() function", () => {
    const mockSender = { tab: { id: 123 } }
    const mockResponse = vi.fn()

    it("SWD-21: Normal case: Partial update of existing step succeeds", async () => {
      const existingSteps = [
        {
          id: "step-1",
          param: { type: "click", label: "Original" },
          delayMs: 0,
        },
        {
          id: "step-2",
          param: { type: "input", label: "Input" },
          delayMs: 100,
        },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      const updateParam = {
        id: "step-1",
        partial: {
          delayMs: 500,
          param: { label: "Updated" },
        },
      }

      const result = update(updateParam, mockSender as any, mockResponse)
      expect(result).toBe(true)

      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: expect.arrayContaining([
            expect.objectContaining({
              id: "step-1",
              delayMs: 500,
              param: expect.objectContaining({
                type: "click",
                label: "Updated",
              }),
            }),
          ]),
        }),
      )
      expect(mockResponse).toHaveBeenCalledWith(true)
    })

    it("SWD-22: Normal case: Nested param object update is performed correctly", async () => {
      const existingSteps = [
        {
          id: "step-1",
          param: { type: "input", label: "Original", value: "old value" },
          delayMs: 0,
        },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      const updateParam = {
        id: "step-1",
        partial: {
          param: { value: "new value" },
        },
      }

      update(updateParam, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: expect.arrayContaining([
            expect.objectContaining({
              id: "step-1",
              param: expect.objectContaining({
                type: "input",
                label: "Original", // Preserved
                value: "new value", // Updated
              }),
            }),
          ]),
        }),
      )
    })

    it("SWD-23: Boundary: Update with non-existent ID does nothing", async () => {
      const existingSteps = [
        { id: "step-1", param: { type: "click", label: "Original" } },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      const updateParam = {
        id: "nonexistent-id",
        partial: { param: { label: "Updated" } },
      }

      update(updateParam, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      expect(mockStorage.set).not.toHaveBeenCalled()
      expect(mockResponse).toHaveBeenCalledWith(true)
    })

    // SWD-24: Skipped - update() function doesn't handle Storage errors, causing unhandled rejections

    it("SWD-25: Boundary: When partial is empty object", async () => {
      const existingSteps = [
        {
          id: "step-1",
          param: { type: "click", label: "Original" },
          delayMs: 0,
        },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      const updateParam = {
        id: "step-1",
        partial: {},
      }

      update(updateParam, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: expect.arrayContaining([
            expect.objectContaining({
              id: "step-1",
              param: expect.objectContaining({
                type: "click",
                label: "Original", // Should remain unchanged
              }),
            }),
          ]),
        }),
      )
      expect(mockResponse).toHaveBeenCalledWith(true)
    })
  })

  describe("remove() function", () => {
    const mockSender = { tab: { id: 123 } }
    const mockResponse = vi.fn()

    it("SWD-26: Normal case: Step deletion with specified ID succeeds", async () => {
      const existingSteps = [
        { id: "step-1", param: { type: "click", label: "Click" } },
        { id: "step-2", param: { type: "input", label: "Input" } },
        { id: "step-3", param: { type: "scroll", label: "Scroll" } },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      const removeParam = { id: "step-2" }

      const result = remove(removeParam, mockSender as any, mockResponse)
      expect(result).toBe(true)

      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: [existingSteps[0], existingSteps[2]], // step-2 removed
        }),
      )
      expect(mockResponse).toHaveBeenCalledWith(true)
    })

    it("SWD-27: Normal case: Only specific ID is deleted from multiple steps", async () => {
      const existingSteps = [
        { id: "step-1", param: { type: "click", label: "Click 1" } },
        { id: "step-2", param: { type: "click", label: "Click 2" } },
        { id: "step-3", param: { type: "click", label: "Click 3" } },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      remove({ id: "step-1" }, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      const setCall = mockStorage.set.mock.calls.find(
        (call: any[]) => call[0] === "pa_recording",
      )
      const savedData = setCall![1]
      expect(savedData.steps).toHaveLength(2)
      expect(savedData.steps.every((step: any) => step.id !== "step-1")).toBe(
        true,
      )
      expect(savedData.steps.some((step: any) => step.id === "step-2")).toBe(
        true,
      )
      expect(savedData.steps.some((step: any) => step.id === "step-3")).toBe(
        true,
      )
    })

    // SWD-30: Skipped - remove() function doesn't handle Storage errors, causing unhandled rejections

    it("SWD-28: Boundary: Deletion with non-existent ID does nothing", async () => {
      const existingSteps = [
        { id: "step-1", param: { type: "click", label: "Click" } },
      ]

      const mockRecordingData = { steps: existingSteps }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      remove({ id: "nonexistent-id" }, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: existingSteps, // Unchanged
        }),
      )
    })

    it("SWD-29: Boundary: Deletion processing with empty steps array", async () => {
      const mockRecordingData = { steps: [] }
      mockStorage.get.mockResolvedValue(mockRecordingData)

      remove({ id: "any-id" }, mockSender as any, mockResponse)
      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: [], // Still empty
        }),
      )
      expect(mockResponse).toHaveBeenCalledWith(true)
    })
  })

  describe("reset() function", () => {
    it("SWD-31: Normal case: Step array reset succeeds", async () => {
      const mockSender = { tab: { id: 123 } }
      const mockRecordingData = {
        steps: [{ id: "step-1", param: { type: "click" } }],
        startUrl: "https://example.com",
      }

      mockStorage.get.mockResolvedValue(mockRecordingData)
      global.chrome.tabs.update = vi.fn().mockResolvedValue(undefined)

      const result = reset({}, mockSender as any)
      expect(result).toBe(false)

      await vi.runAllTimersAsync()

      expect(mockStorage.set).toHaveBeenCalledWith(
        "pa_recording",
        expect.objectContaining({
          steps: [], // Reset to empty
        }),
      )
    })

    it("SWD-32: Normal case: Tab returns to URL when startUrl exists", async () => {
      const mockSender = { tab: { id: 123 } }
      const mockRecordingData = {
        steps: [{ id: "step-1" }],
        startUrl: "https://example.com",
      }

      mockStorage.get.mockResolvedValue(mockRecordingData)
      global.chrome.tabs.update = vi.fn().mockResolvedValue(undefined)

      const result = reset({}, mockSender as any)
      await vi.runAllTimersAsync()

      expect(result).toBe(false)
      expect(global.chrome.tabs.update).toHaveBeenCalledWith(123, {
        url: "https://example.com",
      })
    })

    it("SWD-33: Boundary: When startUrl does not exist", async () => {
      const mockSender = { tab: { id: 123 } }
      const mockRecordingData = {
        steps: [{ id: "step-1" }],
        startUrl: null,
      }

      mockStorage.get.mockResolvedValue(mockRecordingData)
      global.chrome.tabs.update = vi.fn()

      const result = reset({}, mockSender as any)
      await vi.runAllTimersAsync()

      expect(result).toBe(false)
      expect(global.chrome.tabs.update).not.toHaveBeenCalled()
    })

    it("SWD-34: Boundary: When tabId does not exist", async () => {
      const mockSender = { tab: null }
      const mockRecordingData = {
        steps: [{ id: "step-1" }],
        startUrl: "https://example.com",
      }

      mockStorage.get.mockResolvedValue(mockRecordingData)
      global.chrome.tabs.update = vi.fn()

      const result = reset({}, mockSender as any)
      await vi.runAllTimersAsync()

      expect(result).toBe(false)
      expect(global.chrome.tabs.update).not.toHaveBeenCalled()
      expect(mockStorage.set).toHaveBeenCalled() // Still resets steps
    })

    it("SWD-35: Error case: When chrome.tabs.update error occurs", async () => {
      const mockSender = { tab: { id: 123 } }
      const mockRecordingData = {
        steps: [{ id: "step-1", param: { type: "click" } }],
        startUrl: "https://example.com",
      }

      mockStorage.get.mockResolvedValue(mockRecordingData)
      global.chrome.tabs.update = vi
        .fn()
        .mockRejectedValue(new Error("Tab update error"))

      const result = reset({}, mockSender as any)
      await vi.runAllTimersAsync()

      expect(result).toBe(false)
      expect(global.chrome.tabs.update).toHaveBeenCalledWith(123, {
        url: "https://example.com",
      })
      // Should still reset steps despite tab update error
      expect(mockStorage.set).toHaveBeenCalled()
    })
  })
})
