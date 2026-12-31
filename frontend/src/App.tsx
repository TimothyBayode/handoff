import { useEffect } from 'react'
import MarketplacePage from './pages/marketplace'
import AccountPage from './pages/account'
import MyHiresPage from './pages/MyHiresPage'
import HireDetailPage from './pages/HireDetailPage'
import ActivityPage from './pages/ActivityPage'
import ActivityDetailPage from './pages/ActivityDetailPage'
import TransactionsPage from './pages/TransactionsPage'
import TransactionDetailPage from './pages/TransactionDetailPage'
import AskGridPage from './pages/AskGridPage'
import PrivacyPage from './pages/privacy'
import PrivacyPolicyPage from './pages/privacy-policy'
import TermsOfUsePage from './pages/terms-of-use'
import SamplePage from './pages/SamplePage'
import AuthPage from './pages/auth/index'
import DesktopAuthPage from './pages/auth/desktop'
import LandingPage from './pages/landing'
import NotFound from './pages/not-found'
import { hireIdFromPath, isHireDetailPath } from './hires/data'
import { activityIdFromPath, isActivityDetailPath } from './activity/data'
import { isTransactionDetailPath, transactionIdFromPath } from './transactions/data'

export function pageForPath(pathname: string) {
  if (['/', '/index.html'].includes(pathname)) return 'landing'
  if (['/agents', '/agents/', '/agents/index.html'].includes(pathname))
    return 'marketplace'
  if (['/hires', '/hires/', '/hires/index.html'].includes(pathname)) return 'hires'
  if (isHireDetailPath(pathname)) return 'hire-detail'
  if (['/activity', '/activity/', '/activity/index.html'].includes(pathname))
    return 'activity'
  if (isActivityDetailPath(pathname)) return 'activity-detail'
  if (['/transactions', '/transactions/', '/transactions/index.html'].includes(pathname))
    return 'transactions'
  if (isTransactionDetailPath(pathname)) return 'transaction-detail'
  if (['/ask', '/ask/', '/ask/index.html'].includes(pathname))
    return 'ask-grid'
  if (['/privacy', '/privacy/', '/privacy/index.html'].includes(pathname))
    return 'privacy'
  if (['/privacy-policy', '/privacy-policy/', '/privacy-policy/index.html'].includes(pathname))
    return 'privacy-policy'
  if (['/terms-of-use', '/terms-of-use/', '/terms-of-use/index.html'].includes(pathname))
    return 'terms-of-use'
  if (['/sample', '/sample/', '/sample/index.html'].includes(pathname))
    return 'sample'
  if (['/auth/desktop', '/auth/desktop/', '/auth/desktop/index.html'].includes(pathname))
    return 'auth-desktop'
  if (['/auth', '/auth/', '/auth/index.html'].includes(pathname)) return 'auth'
  if (['/profile', '/profile/', '/profile/index.html'].includes(pathname))
    return 'profile'
  if (['/settings', '/settings/', '/settings/index.html'].includes(pathname))
    return 'settings'
  return 'not-found'
}

export function pageTitle(page: ReturnType<typeof pageForPath>) {
  if (page === 'auth') return 'Sign In - Handoff'
  if (page === 'auth-desktop') return 'Approve PC Sign In - Handoff'
  if (page === 'hires') return 'My Hires - Handoff'
  if (page === 'hire-detail') return 'Hire Details - Handoff'
  if (page === 'sample') return 'Sample Brief - Handoff'
  if (page === 'privacy-policy') return 'Privacy Policy - Handoff'
  if (page === 'terms-of-use') return 'Terms of Use - Handoff'
  if (page === 'activity') return 'Activity - Handoff'
  if (page === 'activity-detail') return 'Activity Details - Handoff'
  if (page === 'transactions') return 'Transactions - Handoff'
  if (page === 'transaction-detail') return 'Transaction Details - Handoff'
  if (page === 'ask-grid') return 'Ask Grid - Handoff'
  return 'Handoff - AI Agents Marketplace'
}

export default function App({ pathname }: { pathname: string }) {
  const page = pageForPath(pathname)

  // In-document navigation keeps the session, so the tab title needs updating too.
  useEffect(() => {
    document.title = pageTitle(page)
  }, [page])

  switch (page) {
    case 'landing':
      return <LandingPage />
    case 'marketplace':
      return <MarketplacePage />
    case 'hires':
      return <MyHiresPage />
    case 'hire-detail':
      return <HireDetailPage hireId={hireIdFromPath(pathname)} />
    case 'activity':
      return <ActivityPage />
    case 'activity-detail':
      return <ActivityDetailPage activityId={activityIdFromPath(pathname)} />
    case 'transactions':
      return <TransactionsPage />
    case 'transaction-detail':
      return <TransactionDetailPage transactionId={transactionIdFromPath(pathname)} />
    case 'ask-grid':
      return <AskGridPage />
    case 'privacy':
      return <PrivacyPage />
    case 'privacy-policy':
      return <PrivacyPolicyPage />
    case 'terms-of-use':
      return <TermsOfUsePage />
    case 'sample':
      return <SamplePage />
    case 'auth':
      return <AuthPage />
    case 'auth-desktop':
      return <DesktopAuthPage />
    case 'profile':
    case 'settings':
      return <AccountPage page={page} />
    default:
      return <NotFound />
  }
}
