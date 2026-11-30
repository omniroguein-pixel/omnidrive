'use client'

import { useState } from 'react'
import type { Item, PublicAccount } from '@/lib/types'
import { fileBadge, formatBytes, formatDateTime } from '@/lib/format-ui'

type Props = {
  items: Item[]
  accounts: PublicAccount[]
  showAccount: boolean
  busyId: string | null
  onOpen: (item: Item) => void
  onRename: (item: Item) => void
  onTrash: (item: Item) => void
  onTransfer: (item: Item, targetAccountId: string, mode: 'copy' | 'move') => void
}

function Thumb({ item }: { item: Item }) {
  if (!item.isFolder && item.thumbnailLink) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.thumbnailLink}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        className="h-9 w-9 shrink-0 rounded-md object-cover ring-1 ring-slate-200"
      />
    )
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
      {item.isFolder ? 'DIR' : fileBadge(item).slice(0, 4)}
    </div>
  )
}

export default function FileList({
  items,
  accounts,
  showAccount,
  busyId,
  onOpen,
  onRename,
  onTrash,
  onTransfer,
}: Props) {
  const [transferFor, setTransferFor] = useState<string | null>(null)
  const [targetId, setTargetId] = useState('')

  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => {
        const busy = busyId === item.id
        const downloadHref = `/api/files/${item.accountId}/${item.id}/download`
        const otherAccounts = accounts.filter((account) => account.id !== item.accountId)

        return (
          <li key={`${item.accountId}:${item.id}`} className="px-4 py-3 hover:bg-slate-50/80">
            <div className="flex items-center gap-3">
              <Thumb item={item} />

              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  {item.isFolder ? (
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      className="truncate text-left font-medium text-slate-800 hover:underline"
                    >
                      {item.name}
                    </button>
                  ) : (
                    <a href={downloadHref} className="truncate font-medium text-slate-800 hover:underline">
                      {item.name}
                    </a>
                  )}
                  <span
                    className="shrink-0 text-[11px] text-slate-400"
                    title={`Added ${formatDateTime(item.createdTime ?? item.modifiedTime)}`}
                  >
                    {formatDateTime(item.createdTime ?? item.modifiedTime)}
                  </span>
                  {showAccount && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                      {item.accountEmail}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  {fileBadge(item)} · {formatBytes(item.size)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {!item.isFolder && (
                  <a
                    href={downloadHref}
                    className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onRename(item)}
                  disabled={busy}
                  className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferFor(transferFor === item.id ? null : item.id)
                    setTargetId('')
                  }}
                  disabled={busy || otherAccounts.length === 0}
                  className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
                  title={
                    otherAccounts.length === 0
                      ? 'Connect a second account to copy across drives'
                      : 'Copy or move to another account'
                  }
                >
                  Send
                </button>
                <button
                  type="button"
                  onClick={() => onTrash(item)}
                  disabled={busy}
                  title="Move to trash"
                  className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                >
                  Delete
                </button>
              </div>
            </div>

            {transferFor === item.id && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                <select
                  value={targetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value="">Choose account…</option>
                  {otherAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.email}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!targetId}
                  onClick={() => onTransfer(item, targetId, 'copy')}
                  className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  Copy
                </button>
                <button
                  type="button"
                  disabled={!targetId}
                  onClick={() => onTransfer(item, targetId, 'move')}
                  className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-40"
                >
                  Move
                </button>
                <span className="text-[11px] text-slate-400">
                  Lands in that account&apos;s Drive root.
                </span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
