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
        className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
      />
    )
  }

  const folder = item.isFolder
  return (
    <div
      className={[
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold uppercase tracking-wide',
        folder
          ? 'bg-[rgba(243,201,105,0.14)] text-[var(--od-gold)] ring-1 ring-[rgba(243,201,105,0.22)]'
          : 'bg-[rgba(65,209,199,0.12)] text-[var(--od-teal)] ring-1 ring-[rgba(65,209,199,0.2)]',
      ].join(' ')}
      aria-hidden="true"
    >
      {folder ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M3.5 6.75A2.25 2.25 0 0 1 5.75 4.5h4.086c.464 0 .909.184 1.237.513l1.164 1.164c.14.14.331.22.53.22h5.483A2.25 2.25 0 0 1 20.5 8.647v8.603a2.25 2.25 0 0 1-2.25 2.25H5.75a2.25 2.25 0 0 1-2.25-2.25Z" />
        </svg>
      ) : (
        fileBadge(item).slice(0, 4)
      )}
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
    <ul className="divide-y divide-[var(--od-line)]">
      {items.map((item) => {
        const busy = busyId === item.id
        const downloadHref = `/api/files/${item.accountId}/${item.id}/download`
        const otherAccounts = accounts.filter((account) => account.id !== item.accountId)
        const stamp = formatDateTime(item.createdTime ?? item.modifiedTime)

        return (
          <li key={`${item.accountId}:${item.id}`} className="px-4 py-4 transition hover:bg-white/[0.02] sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 items-start gap-3 sm:flex-1">
                <Thumb item={item} />

                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {item.isFolder ? (
                      <button
                        type="button"
                        onClick={() => onOpen(item)}
                        className="od-file-link truncate text-left text-[0.98rem] font-semibold text-[var(--od-text)] hover:text-[var(--od-teal)]"
                      >
                        {item.name}
                      </button>
                    ) : (
                      <a
                        href={downloadHref}
                        className="od-file-link truncate text-[0.98rem] font-semibold text-[var(--od-text)] hover:text-[var(--od-teal)]"
                      >
                        {item.name}
                      </a>
                    )}
                    <span className="shrink-0 font-mono text-[11px] text-[var(--od-dim)]" title={`Added ${stamp}`}>
                      {stamp}
                    </span>
                    {showAccount && (
                      <span className="max-w-full truncate rounded-full bg-white/6 px-2 py-0.5 text-[11px] text-[var(--od-muted)] ring-1 ring-white/8">
                        {item.accountEmail}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--od-muted)]">
                    {fileBadge(item)}
                    <span className="px-1.5 text-[var(--od-dim)]">•</span>
                    {formatBytes(item.size)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:flex-wrap sm:justify-end">
                {!item.isFolder && (
                  <a href={downloadHref} className="od-row-action">
                    Download
                  </a>
                )}
                <button type="button" onClick={() => onRename(item)} disabled={busy} className="od-row-action">
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferFor(transferFor === item.id ? null : item.id)
                    setTargetId('')
                  }}
                  disabled={busy || otherAccounts.length === 0}
                  className="od-row-action"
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
                  className="od-row-action od-row-action-danger"
                >
                  Delete
                </button>
              </div>
            </div>

            {transferFor === item.id && (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[var(--od-line)] bg-[rgba(3,17,28,0.35)] p-3 sm:flex-row sm:items-center">
                <select
                  value={targetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  className="od-input sm:max-w-xs"
                  aria-label={`Destination account for ${item.name}`}
                >
                  <option value="">Choose destination account…</option>
                  {otherAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.email}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2 sm:flex">
                  <button type="button" disabled={!targetId} onClick={() => onTransfer(item, targetId, 'copy')} className="od-btn-primary px-3 py-2 text-sm">
                    Copy
                  </button>
                  <button type="button" disabled={!targetId} onClick={() => onTransfer(item, targetId, 'move')} className="od-btn px-3 py-2 text-sm">
                    Move
                  </button>
                </div>
                <span className="text-xs text-[var(--od-dim)] sm:ml-auto">Lands in that account&apos;s Drive root.</span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
