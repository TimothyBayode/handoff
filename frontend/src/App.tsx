import MarketplacePage from './pages/marketplace'
import AccountPage from './pages/account'
import MyHiresPage from './pages/MyHiresPage'
import HireDetailPage from './pages/HireDetailPage'
import PrivacyPage from './pages/privacy'
import AuthPage from './pages/auth/index'
import LandingPage from './pages/landing'
import NotFound from './pages/not-found'
import { findHireForPath } from './hires/data'

export function pageForPath(pathname: string) {
  if (['/', '/index.html'].includes(pathname)) return 'landing'
  if (['/agents', '/agents/', '/agents/index.html'].includes(pathname))
    return 'marketplace'
  if (['/hires', '/hires/', '/hires/index.html'].includes(pathname)) return 'hires'
  if (findHireForPath(pathname)) return 'hire-detail'
  if (['/privacy', '/privacy/', '/privacy/index.html'].includes(pathname))
    return 'privacy'
  if (['/auth', '/auth/', '/auth/index.html'].includes(pathname)) return 'auth'
  if (['/profile', '/profile/', '/profile/index.html'].includes(pathname))
    return 'profile'
  if (['/settings', '/settings/', '/settings/index.html'].includes(pathname))
    return 'settings'
  return 'not-found'
}

export default function App({ pathname }: { pathname: string }) {
  const page = pageForPath(pathname)
  switch (page) {
    case 'landing':
      return <LandingPage />
    case 'marketplace':
      return <MarketplacePage />
    case 'hires':
      return <MyHiresPage />
    case 'hire-detail': {
      const hire = findHireForPath(pathname)
      return hire ? <HireDetailPage hire={hire} /> : <NotFound />
    }
    case 'privacy':
      return <PrivacyPage />
    case 'auth':
      return <AuthPage />
    case 'profile':
    case 'settings':
      return <AccountPage page={page} />
    default:
      return <NotFound />
  }
}
