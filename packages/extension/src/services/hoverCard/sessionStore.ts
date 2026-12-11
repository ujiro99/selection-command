import { BaseStorage } from "@/services/storage/index"
import type { SESSION_STORAGE_KEY } from "@/services/storage/const"

/** State of a window kept in session storage, shared by every context. */
export type SessionStore<T> = {
  get: () => Promise<T | null>
  set: (state: T | null) => Promise<boolean>
  subscribe: (cb: (state: T | null) => void) => () => void
}

/** A store of one value in session storage; null while it is unset. */
export function createSessionStore<T>(
  key: SESSION_STORAGE_KEY,
): SessionStore<T> {
  return {
    get: () => BaseStorage.get<T | null>(key),
    set: (state) => BaseStorage.set(key, state),
    subscribe: (cb) =>
      BaseStorage.addListener<T | null>(key, (v: T | null) => cb(v ?? null)),
  }
}
