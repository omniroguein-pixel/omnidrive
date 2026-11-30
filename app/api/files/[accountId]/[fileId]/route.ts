import { NextResponse } from 'next/server'
import { errorMessage } from '@/lib/env'
import { renameFile, requireAccount, trashFile } from '@/lib/google'

type RouteParams = { params: Promise<{ accountId: string; fileId: string }> }

export async function PATCH(request: Request, { params }: RouteParams) {
  const { accountId, fileId } = await params
  try {
    const body = (await request.json()) as { name?: string }
    const name = body.name?.trim()
    if (!name) return NextResponse.json({ error: 'name is required' }, { status: 400 })

    const account = await requireAccount(accountId)
    const file = await renameFile(account, fileId, name)
    return NextResponse.json({ ok: true, name: file.name })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  const { accountId, fileId } = await params
  try {
    const account = await requireAccount(accountId)
    await trashFile(account, fileId)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}
