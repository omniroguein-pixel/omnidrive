import { NextResponse } from 'next/server'
import { getAccount, listAccounts, type PublicAccount } from '@/lib/db'
import { errorMessage } from '@/lib/env'
import { requireAccount, startResumableUpload } from '@/lib/google'

function freeSpace(account: PublicAccount): number {
  if (!account.quotaLimit) return 0
  return account.quotaLimit - (account.quotaUsage ?? 0)
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string
      mimeType?: string
      size?: number
      accountId?: string
      parentId?: string
    }
    const name = body.name?.trim()
    if (!name) return NextResponse.json({ error: 'name is required' }, { status: 400 })

    let account = body.accountId ? await requireAccount(body.accountId) : null
    if (!account) {
      const accounts = await listAccounts()
      if (accounts.length === 0) {
        return NextResponse.json({ error: 'Connect a Google account first' }, { status: 400 })
      }
      const target = [...accounts].sort((a, b) => freeSpace(b) - freeSpace(a))[0]
      account = await getAccount(target.id)
      if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    }

    const uploadUrl = await startResumableUpload(account, {
      name,
      mimeType: body.mimeType,
      parentId: body.parentId || 'root',
      size: body.size,
      origin: request.headers.get('origin') ?? undefined,
    })

    return NextResponse.json({ uploadUrl, accountId: account.id, accountEmail: account.email })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}
