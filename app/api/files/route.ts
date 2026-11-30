import { NextResponse, type NextRequest } from 'next/server'
import { getAccount, listAccounts } from '@/lib/db'
import { errorMessage } from '@/lib/env'
import { listFolder, requireAccount, searchFiles } from '@/lib/google'
import { toItem, type Item } from '@/lib/items'

type AccountRef = { id: string; email: string }

function sortItems(items: Item[]): Item[] {
  return items.sort((a, b) => {
    if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1
    if (a.isFolder) return a.name.localeCompare(b.name, undefined, { numeric: true })
    return (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '')
  })
}

export async function GET(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get('accountId')
  const folderId = request.nextUrl.searchParams.get('folderId')
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? ''
  const errors: string[] = []

  try {
    if (query) {
      if (query.length < 2) return NextResponse.json({ items: [], errors })
      const accounts = await listAccounts()
      const results = await Promise.allSettled(
        accounts.map(async (account) => {
          const row = await getAccount(account.id)
          if (!row) return []
          const files = await searchFiles(row, query)
          return files.map((file) => toItem(file, account))
        }),
      )
      const items: Item[] = []
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') items.push(...result.value)
        else errors.push(`${accounts[index].email}: ${errorMessage(result.reason)}`)
      })
      return NextResponse.json({ items: sortItems(items).slice(0, 200), errors })
    }

    if (accountId) {
      const account = await requireAccount(accountId)
      const files = await listFolder(account, folderId || 'root')
      const ref: AccountRef = { id: account.id, email: account.email }
      return NextResponse.json({ items: sortItems(files.map((file) => toItem(file, ref))), errors })
    }

    const accounts = await listAccounts()
    const results = await Promise.allSettled(
      accounts.map(async (account) => {
        const row = await getAccount(account.id)
        if (!row) return []
        const files = await listFolder(row, 'root')
        return files.map((file) => toItem(file, account))
      }),
    )
    const items: Item[] = []
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') items.push(...result.value)
      else errors.push(`${accounts[index].email}: ${errorMessage(result.reason)}`)
    })
    return NextResponse.json({ items: sortItems(items), errors })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error), errors }, { status: 500 })
  }
}
