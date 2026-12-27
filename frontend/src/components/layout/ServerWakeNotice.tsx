import { useIsFetching } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useServerAway, useServerReturn } from '@/data/liveOrSaved'

const SLOW_AFTER_MS = 6_000

/**
 * Header data every page loads in the background (account, balance, cart count, bell, suggestions). The catalog is
 * served from the CDN even while the API sleeps, so waiting on these alone shouldn't put a banner over a page that
 * is already showing; they count only on the page where they are the main content.
 */
const BACKGROUND: Record<string, string | undefined> = {
  me: '/account',
  wallet: '/wallet',
  cart: '/cart',
  wishlist: '/wishlist',
  notifications: '/account/notifications',
  suggest: undefined,
  'auth-providers': '/signin',
}

/**
 * The hosted API sleeps after a quiet spell and takes a minute or two to start again. Say so, both when the page is
 * showing the saved catalog and when something only the server knows (a cart, a wallet) is still loading.
 */
export function ServerWakeNotice() {
  useServerReturn()
  const away = useServerAway()
  const { pathname } = useLocation()
  const fetching =
    useIsFetching({
      predicate: (q) => {
        const root = String(q.queryKey[0])
        if (!(root in BACKGROUND)) return true
        const home = BACKGROUND[root]
        return (
          home !== undefined && (pathname.startsWith(home) || (root === 'cart' && pathname === '/checkout'))
        )
      },
    }) > 0
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!fetching) return
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [fetching])

  if (!away && !slow) return null
  return (
    <div role="status" className="border-b border-border bg-surface-2">
      <p className="page-width page-gutter flex items-center gap-2 py-2 text-sm">
        <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        {away
          ? 'The store server is starting up. You can browse a saved copy of the catalog until it’s ready; the cart, wallet and checkout will connect on their own.'
          : 'Starting up the store server. It sleeps when nobody is visiting and is usually back within two minutes; this page will fill in on its own.'}
      </p>
    </div>
  )
}
