import { NextResponse } from 'next/server'
import { getAccount, listAccounts, removeAccount, saveQuota } from '@/lib/db'
import { errorMessage } from '@/lib/env'
import { accessTokenFor, fetchAbout, revokeToken } from '@/lib/google'

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const account = await getAccount(id)
    if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })

    const token = await accessTokenFor(account)
    const about = await fetchAbout(token)
    await saveQuota(
      account.id,
      about.storageQuota?.limit ? Number(about.storageQuota.limit) : null,
      about.storageQuota?.usage ? Number(about.storageQuota.usage) : null,
    )
    return NextResponse.json({ accounts: await listAccounts() })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const account = await getAccount(id)
    if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    await revokeToken(account)
    await removeAccount(id)
    return NextResponse.json({ accounts: await listAccounts() })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}
