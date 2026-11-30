import { NextResponse } from 'next/server'
import {
  createSessionValue,
  passcodeMatches,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from '@/lib/crypto'

export async function POST(request: Request) {
  let passcode = ''
  try {
    const body = (await request.json()) as { passcode?: unknown }
    passcode = typeof body.passcode === 'string' ? body.passcode : ''
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (!passcodeMatches(passcode)) {
    return NextResponse.json({ error: 'Wrong passcode' }, { status: 401 })
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE, createSessionValue(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
  return response
}
