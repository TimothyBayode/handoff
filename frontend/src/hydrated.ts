import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/** False for server pre-rendering and the hydration pass, true afterwards. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false)
}
