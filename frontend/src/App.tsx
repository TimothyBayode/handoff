import MarketplacePage from './pages/marketplace'
import AccountPage from './pages/account'
import MyHiresPage from './pages/MyHiresPage'
import HireDetailPage from './pages/HireDetailPage'
import PrivacyPage from './pages/privacy'
import NotFound from './pages/not-found'
import { findHireForPath } from './hires/data'

export function pageForPath(pathname: string) {
  if (['/', '/index.html', '/agents', '/agents/', '/agents/index.html'].includes(pathname))
    return 'marketplace'
  if (['/hires', '/hires/', '/hires/index.html'].includes(pathname)) return 'hires'
  if (findHireForPath(pathname)) return 'hire-detail'
  if (['/privacy', '/privacy/', '/privacy/index.html'].includes(pathname))
    return 'privacy'
  if (['/profile', '/profile/', '/profile/index.html'].includes(pathname))
    return 'profile'
  if (['/settings', '/settings/', '/settings/index.html'].includes(pathname))
    return 'settings'
  return 'not-found'
}

export default function App({ pathname }: { pathname: string }) {
  const page = pageForPath(pathname)
  switch (page) {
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
    case 'profile':
    case 'settings':
      return <AccountPage page={page} />
    default:
      return <NotFound />
  }
}
