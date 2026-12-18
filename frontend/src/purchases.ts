import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchCatalogue,
  fetchDevices,
  fetchPurchases,
  PURCHASES_EVENT,
  type CatalogueAgent,
  type Device,
  type Purchases,
} from './commerce'
import { buildHires, type Hire } from './hires/data'
import { useHydrated } from './hydrated'
import { useCommerceAccountState } from './pi-auth'

export type AccountData = {
  account: ReturnType<typeof useCommerceAccountState>['account']
  catalogue: CatalogueAgent[]
  catalogueLoading: boolean
  purchases: Purchases | null
  devices: Device[]
  loading: boolean
  signedOut: boolean
  error: string
  hires: Hire[]
  hydrated: boolean
  reload: () => void
}

export function useAccountData(): AccountData {
  const hydrated = useHydrated()
  const { account, loading: sessionLoading } = useCommerceAccountState()
  const accountId = account?.id ?? null
  const [catalogue, setCatalogue] = useState<CatalogueAgent[]>([])
  const [catalogueLoading, setCatalogueLoading] = useState(true)
  const [purchases, setPurchases] = useState<Purchases | null>(null)
  const [devices, setDevices] = useState<Device[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void fetchCatalogue(controller.signal).then((items) => {
      if (controller.signal.aborted) return
      setCatalogue(items)
      setCatalogueLoading(false)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const refresh = () => setVersion(current => current + 1)
    window.addEventListener(PURCHASES_EVENT, refresh)
    return () => window.removeEventListener(PURCHASES_EVENT, refresh)
  }, [])

  useEffect(() => {
    if (sessionLoading) return
    if (!accountId) {
      setPurchases(null)
      setDevices([])
      setDataLoading(false)
      setError('')
      return
    }
    const controller = new AbortController()
    setDataLoading(true)
    setError('')
    void Promise.all([
      fetchPurchases(controller.signal),
      fetchDevices(controller.signal).catch(() => []),
    ]).then(([nextPurchases, nextDevices]) => {
      if (controller.signal.aborted) return
      if (nextPurchases === null) {
        setPurchases(null)
        setDevices([])
        setError('Handoff could not load your hire records. Try again shortly.')
        setDataLoading(false)
        return
      }
      setPurchases(nextPurchases)
      setDevices(nextDevices ?? [])
      setDataLoading(false)
    }).catch((failure) => {
      if (controller.signal.aborted) return
      setError(failure instanceof Error ? failure.message : 'Handoff could not load your account records.')
      setPurchases(null)
      setDevices([])
      setDataLoading(false)
    })
    return () => controller.abort()
  }, [accountId, sessionLoading, version])

  const reload = useCallback(() => setVersion(current => current + 1), [])
  const hires = useMemo(() => purchases ? buildHires(purchases, catalogue) : [], [purchases, catalogue])
  return {
    account,
    catalogue,
    catalogueLoading,
    purchases,
    devices,
    loading: sessionLoading || dataLoading,
    signedOut: !sessionLoading && !accountId,
    error,
    hires,
    hydrated,
    reload,
  }
}
