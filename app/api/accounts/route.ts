import { NextResponse } from 'next/server'
import { listAccounts } from '@/lib/db'
import { errorMessage, hasEnv } from '@/lib/env'
import { googleConfigured } from '@/lib/google'

export async function GET() {
  const issues: string[] = []

  if (!googleConfigured()) {
    issues.push('Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.')
  }
  if (!hasEnv('TOKEN_ENCRYPTION_KEY')) {
    issues.push('TOKEN_ENCRYPTION_KEY is missing, so stored tokens cannot be decrypted.')
  }

  let accounts: Awaited<ReturnType<typeof listAccounts>> = []
  let storageReady = true
  try {
    accounts = await listAccounts()
  } catch (error) {
    storageReady = false
    issues.push(`Account storage unavailable: ${errorMessage(error)}`)
  }

  return NextResponse.json({ accounts, ready: issues.length === 0, storageReady, issues })
}
