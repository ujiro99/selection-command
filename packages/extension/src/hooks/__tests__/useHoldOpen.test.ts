import { describe, it, expect } from "vitest"
import { renderHook, act } from "@testing-library/react"
import { useHoldOpen } from "../useHoldOpen"

describe("useHoldOpen", () => {
  it("HO-01: holds the popup open until the key is released", () => {
    const { result } = renderHook(() => useHoldOpen())
    expect(result.current.held).toBe(false)
    act(() => result.current.holdOpen("cmd-1", true))
    expect(result.current.held).toBe(true)
    act(() => result.current.holdOpen("cmd-1", false))
    expect(result.current.held).toBe(false)
  })

  it("HO-02: stays held while another key holds it", () => {
    // The window moves to another item: it holds before the first releases.
    const { result } = renderHook(() => useHoldOpen())
    act(() => result.current.holdOpen("cmd-1", true))
    act(() => result.current.holdOpen("cmd-2", true))
    act(() => result.current.holdOpen("cmd-1", false))
    expect(result.current.held).toBe(true)
    act(() => result.current.holdOpen("cmd-2", false))
    expect(result.current.held).toBe(false)
  })

  it("HO-03: counts a key once", () => {
    const { result } = renderHook(() => useHoldOpen())
    act(() => result.current.holdOpen("cmd-1", true))
    act(() => result.current.holdOpen("cmd-1", true))
    act(() => result.current.holdOpen("cmd-1", false))
    expect(result.current.held).toBe(false)
  })

  it("HO-04: keeps the same function across renders", () => {
    const { result, rerender } = renderHook(() => useHoldOpen())
    const first = result.current.holdOpen
    act(() => result.current.holdOpen("cmd-1", true))
    rerender()
    expect(result.current.holdOpen).toBe(first)
  })
})
