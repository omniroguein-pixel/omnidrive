import { NextResponse } from 'next/server'
import { errorMessage } from '@/lib/env'
import { createFolder, requireAccount } from '@/lib/google'
import { toItem } from '@/lib/items'

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { accountId?: string; parentId?: string; name?: string }
    const name = body.name?.trim()
    if (!body.accountId || !name) {
      return NextResponse.json({ error: 'accountId and name are required' }, { status: 400 })
    }

    const account = await requireAccount(body.accountId)
    const folder = await createFolder(account, body.parentId || 'root', name)
    return NextResponse.json({
      item: toItem(folder, { id: account.id, email: account.email }),
    })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}
