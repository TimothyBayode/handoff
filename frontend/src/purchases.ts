import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchCatalogue,
  fetchJobs,
  fetchPurchases,
  PURCHASES_EVENT,
  type CatalogueAgent,
  type Credit,
  type JobSummary,
  type PendingIntent,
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
  credits: Credit[]
  pending: PendingIntent[]
  jobs: JobSummary[]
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
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const loadedRef = useRef(false)
  const accountRef = useRef<string | null>(null)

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
      accountRef.current = null
      loadedRef.current = false
      setPurchases(null)
      setJobs([])
      setDataLoading(false)
      setError('')
      return
    }
    const accountChanged = accountRef.current !== accountId
    if (accountChanged) {
      accountRef.current = accountId
      loadedRef.current = false
      setPurchases(null)
      setJobs([])
    }
    const controller = new AbortController()
    setDataLoading(!loadedRef.current)
    setError('')
    void Promise.all([
      fetchPurchases(controller.signal),
      fetchJobs(controller.signal),
    ]).then(([nextPurchases, nextJobs]) => {
      if (controller.signal.aborted) return
      if (nextPurchases === null || nextJobs === null) {
        loadedRef.current = false
        setPurchases(null)
        setJobs([])
        setError('Handoff could not load your job credits and hosted jobs. Try again shortly.')
        setDataLoading(false)
        return
      }
      loadedRef.current = true
      setPurchases(nextPurchases)
      setJobs(nextJobs)
      setDataLoading(false)
    }).catch((failure) => {
      if (controller.signal.aborted) return
      loadedRef.current = false
      setError(failure instanceof Error ? failure.message : 'Handoff could not load your account records.')
      setPurchases(null)
      setJobs([])
      setDataLoading(false)
    })
    return () => controller.abort()
  }, [accountId, sessionLoading, version])

  const reload = useCallback(() => setVersion(current => current + 1), [])
  const credits = useMemo(() => purchases?.credits ?? [], [purchases])
  const pending = useMemo(() => purchases?.pending ?? [], [purchases])
  const hires = useMemo(
    () => purchases ? buildHires(purchases, jobs, catalogue) : [],
    [purchases, jobs, catalogue],
  )
  return {
    account,
    catalogue,
    catalogueLoading,
    purchases,
    credits,
    pending,
    jobs,
    loading: sessionLoading || dataLoading,
    signedOut: !sessionLoading && !accountId,
    error,
    hires,
    hydrated,
    reload,
  }
}
