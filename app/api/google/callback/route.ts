import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { appOrigin, errorMessage } from '@/lib/env'
import { connectAccount, exchangeCode } from '@/lib/google'

const STATE_COOKIE = 'vd_oauth_state'

function backToApp(request: Request, params: Record<string, string>) {
  const url = new URL('/', request.url)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return NextResponse.redirect(url)
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const googleError = url.searchParams.get('error')
  if (googleError) {
    return backToApp(request, { error: `google:${googleError}` })
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const store = await cookies()
  const expectedState = store.get(STATE_COOKIE)?.value

  if (!code || !state || !expectedState || state !== expectedState) {
    return backToApp(request, { error: 'oauth-state-mismatch' })
  }

  try {
    const origin = appOrigin(request)
    const tokens = await exchangeCode(code, origin)
    await connectAccount(tokens)
    const response = backToApp(request, { connected: '1' })
    response.cookies.set(STATE_COOKIE, '', { path: '/', maxAge: 0 })
    return response
  } catch (error) {
    return backToApp(request, { error: errorMessage(error) })
  }
}
