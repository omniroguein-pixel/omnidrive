import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { appOrigin } from '@/lib/env'
import { buildAuthUrl, googleConfigured } from '@/lib/google'

const STATE_COOKIE = 'vd_oauth_state'

export async function GET(request: Request) {
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL('/?error=google-not-configured', request.url))
  }

  const state = randomBytes(24).toString('base64url')
  const origin = appOrigin(request)
  const response = NextResponse.redirect(buildAuthUrl(origin, state))
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  })
  return response
}
