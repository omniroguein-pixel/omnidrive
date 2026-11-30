import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isValidSession, SESSION_COOKIE } from '@/lib/crypto'

const PUBLIC_PATHS = new Set(['/login', '/api/auth/login'])

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const authenticated = isValidSession(request.cookies.get(SESSION_COOKIE)?.value)

  if (PUBLIC_PATHS.has(pathname)) {
    if (pathname === '/login' && authenticated) {
      return NextResponse.redirect(new URL('/', request.url))
    }
    return NextResponse.next()
  }

  if (authenticated) return NextResponse.next()

  if (pathname.startsWith('/api')) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  return NextResponse.redirect(url)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
