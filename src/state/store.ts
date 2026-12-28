import { useSyncExternalStore } from 'react'

export class Store<T extends object> {
  private listeners = new Set<() => void>()
  constructor(private value: T) {}

  get = (): T => this.value

  set(patch: Partial<T>): void {
    this.value = { ...this.value, ...patch }
    for (const l of this.listeners) l()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}

/** select 必須傳回原始值或既有的參考，不可每次建立新物件。 */
export function useStore<T extends object, R>(store: Store<T>, select: (value: T) => R): R {
  return useSyncExternalStore(store.subscribe, () => select(store.get()))
}
