'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Item, PublicAccount } from '@/lib/types'
import { formatBytes } from '@/lib/format-ui'
import FileList from './FileList'

type Crumb = { accountId: string; accountEmail: string; id: string; name: string }

type AccountsResponse = {
  accounts?: PublicAccount[]
  ready?: boolean
  storageReady?: boolean
  issues?: string[]
}

type FilesResponse = { items?: Item[]; errors?: string[]; error?: string }

type UploadInit = { uploadUrl?: string; accountEmail?: string; error?: string }

type UploadState = {
  totalBytes: number
  uploadedBytes: number
  totalFiles: number
  completedFiles: number
}

const ERROR_TEXT: Record<string, string> = {
  'google-not-configured':
    'Google OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local, then restart the server.',
  'oauth-state-mismatch': 'That sign-in attempt expired. Start the connection again.',
}

const directoryAttributes: Record<string, string> = { webkitdirectory: '', directory: '' }

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default function DriveApp() {
  const router = useRouter()
  const [accounts, setAccounts] = useState<PublicAccount[]>([])
  const [ready, setReady] = useState(true)
  const [issues, setIssues] = useState<string[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [crumbs, setCrumbs] = useState<Crumb[]>([])
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [upload, setUpload] = useState<UploadState | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [rootTarget, setRootTarget] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const directoryInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('connected')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotice('Google account connected. Its Drive now appears below.')
    }
    const raw = params.get('error')
    if (raw) {
      setError(ERROR_TEXT[raw] ?? decodeURIComponent(raw))
    }
    if (params.toString()) window.history.replaceState({}, '', '/')
  }, [])

  const refreshAccounts = useCallback(async () => {
    const res = await fetch('/api/accounts', { cache: 'no-store' })
    if (res.status === 401) {
      router.replace('/login')
      return
    }
    const data = (await res.json()) as AccountsResponse
    setAccounts(data.accounts ?? [])
    setReady(Boolean(data.ready))
    setIssues(data.issues ?? [])
  }, [router])

  const loadItems = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams()
    if (debounced.length >= 2) {
      params.set('q', debounced)
    } else if (crumbs.length > 0) {
      params.set('accountId', crumbs[0].accountId)
      params.set('folderId', crumbs[crumbs.length - 1].id)
    }

    try {
      const res = await fetch(`/api/files?${params.toString()}`, { cache: 'no-store' })
      const data = (await res.json()) as FilesResponse
      if (!res.ok) throw new Error(data.error ?? `Could not list files (${res.status})`)
      setItems(data.items ?? [])
      if (data.errors?.length) setError(data.errors.join(' · '))
    } catch (err) {
      setItems([])
      setError(describeError(err))
    } finally {
      setLoading(false)
    }
  }, [crumbs, debounced])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshAccounts()
  }, [refreshAccounts])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadItems()
  }, [loadItems])

  const searching = debounced.length >= 2
  const currentAccount = crumbs[0]
  const currentFolderId = crumbs.length > 0 ? crumbs[crumbs.length - 1].id : undefined

  const totals = useMemo(() => {
    let limit = 0
    let usage = 0
    let known = 0
    for (const account of accounts) {
      if (account.quotaLimit) {
        limit += account.quotaLimit
        usage += account.quotaUsage ?? 0
        known += 1
      }
    }
    return { limit, usage, known }
  }, [accounts])

  const defaultRootId = useMemo(() => {
    let best: PublicAccount | null = null
    let bestFree = -1
    for (const account of accounts) {
      const free = account.quotaLimit ? account.quotaLimit - (account.quotaUsage ?? 0) : 0
      if (!best || free > bestFree) {
        best = account
        bestFree = free
      }
    }
    return best?.id ?? ''
  }, [accounts])

  const targetRootId = accounts.some((account) => account.id === rootTarget)
    ? rootTarget
    : defaultRootId
  const activeAccountId = currentAccount?.accountId ?? targetRootId

  const uploadPercent = upload
    ? upload.totalBytes > 0
      ? Math.min(100, Math.round((upload.uploadedBytes / upload.totalBytes) * 100))
      : Math.round((upload.completedFiles / Math.max(1, upload.totalFiles)) * 100)
    : 0

  async function mutate(input: RequestInfo | URL, init?: RequestInit) {
    const res = await fetch(input, init)
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      throw new Error(data?.error ?? `Request failed (${res.status})`)
    }
  }

  const openFolder = (item: Item) => {
    setNotice('')
    setCrumbs((prev) => [
      ...prev,
      { accountId: item.accountId, accountEmail: item.accountEmail, id: item.id, name: item.name },
    ])
  }

  const goToCrumb = (index: number) => {
    setQuery('')
    setCrumbs((prev) => (index < 0 ? [] : prev.slice(0, index + 1)))
  }

  const createFolder = async () => {
    const accountId = activeAccountId
    if (!accountId) return
    const parentId = currentFolderId ?? 'root'
    const name = window.prompt('New folder name')
    if (!name?.trim()) return
    setBusyId('new-folder')
    try {
      await mutate('/api/files/folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId,
          parentId,
          name: name.trim(),
        }),
      })
      setNotice(`Folder "${name.trim()}" created.`)
      await loadItems()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusyId(null)
    }
  }

  const renameItem = async (item: Item) => {
    const name = window.prompt('Rename to', item.name)
    if (!name?.trim() || name.trim() === item.name) return
    setBusyId(item.id)
    try {
      await mutate(`/api/files/${item.accountId}/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      setNotice(`Renamed to "${name.trim()}".`)
      await loadItems()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusyId(null)
    }
  }

  const trashItem = async (item: Item) => {
    if (!window.confirm(`Move "${item.name}" to trash? It stays recoverable in Google Drive for 30 days.`)) {
      return
    }
    setBusyId(item.id)
    try {
      await mutate(`/api/files/${item.accountId}/${item.id}`, { method: 'DELETE' })
      setNotice(`"${item.name}" moved to trash.`)
      await Promise.all([loadItems(), refreshAccounts()])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusyId(null)
    }
  }

  const transferItem = async (item: Item, targetAccountId: string, mode: 'copy' | 'move') => {
    setBusyId(item.id)
    setNotice('')
    try {
      await mutate('/api/files/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId: item.accountId,
          fileId: item.id,
          targetAccountId,
          mode,
        }),
      })
      setNotice(`${mode === 'copy' ? 'Copied' : 'Moved'} "${item.name}" across accounts.`)
      await Promise.all([loadItems(), refreshAccounts()])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusyId(null)
    }
  }

  const uploadOne = async (
    file: File,
    accountId: string,
    parentId: string,
    onProgress: (loaded: number) => void,
  ) => {
    const initRes = await fetch('/api/upload/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        accountId,
        parentId,
      }),
    })
    const init = (await initRes.json()) as UploadInit
    if (!initRes.ok || !init.uploadUrl) {
      throw new Error(init.error ?? `Could not start upload for ${file.name}`)
    }
    const uploadUrl = init.uploadUrl
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', uploadUrl)
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded)
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(file.size)
          resolve()
        } else {
          reject(new Error(`Upload failed for ${file.name} (${xhr.status})`))
        }
      }
      xhr.onerror = () =>
        reject(new Error(`Upload failed for ${file.name} — network or CORS error`))
      xhr.ontimeout = () => reject(new Error(`Upload timed out for ${file.name}`))
      xhr.send(file)
    })
  }

  const uploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const accountId = activeAccountId
    if (!accountId) {
      setError('Connect an account first.')
      return
    }
    const parentId = currentFolderId ?? 'root'
    const list = Array.from(files)
    setError('')
    setNotice('')
    setUpload({
      totalBytes: list.reduce((sum, file) => sum + file.size, 0),
      uploadedBytes: 0,
      totalFiles: list.length,
      completedFiles: 0,
    })
    let completed = 0
    try {
      for (const file of list) {
        let lastLoaded = 0
        await uploadOne(file, accountId, parentId, (loaded) => {
          const delta = Math.max(0, loaded - lastLoaded)
          lastLoaded = loaded
          setUpload((prev) => (prev ? { ...prev, uploadedBytes: prev.uploadedBytes + delta } : prev))
        })
        completed += 1
        setUpload((prev) => (prev ? { ...prev, completedFiles: completed } : prev))
      }
      setNotice(`Uploaded ${list.length} file${list.length === 1 ? '' : 's'}.`)
      await Promise.all([loadItems(), refreshAccounts()])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setUpload(null)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const uploadDirectory = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const accountId = activeAccountId
    if (!accountId) {
      setError('Connect an account first.')
      return
    }
    const baseParent = currentFolderId ?? 'root'
    const list = Array.from(files)
    setError('')
    setNotice('')
    setUpload({
      totalBytes: list.reduce((sum, file) => sum + file.size, 0),
      uploadedBytes: 0,
      totalFiles: list.length,
      completedFiles: 0,
    })
    let completed = 0
    try {
      const folders = new Map<string, string>([['', baseParent]])
      let uploaded = 0
      for (const file of list) {
        const relative =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
        const parts = relative.split('/').filter(Boolean)
        const fileName = parts.pop()
        if (!fileName) {
          completed += 1
          setUpload((prev) => (prev ? { ...prev, completedFiles: completed } : prev))
          continue
        }

        let parentId = baseParent
        let pathKey = ''
        for (const segment of parts) {
          pathKey = pathKey ? `${pathKey}/${segment}` : segment
          const cached = folders.get(pathKey)
          if (cached) {
            parentId = cached
            continue
          }
          const res = await fetch('/api/files/folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, parentId, name: segment }),
          })
          const data = (await res.json()) as { item?: { id: string }; error?: string }
          if (!res.ok || !data.item) {
            throw new Error(data.error ?? `Could not create folder "${segment}"`)
          }
          folders.set(pathKey, data.item.id)
          parentId = data.item.id
        }

        let lastLoaded = 0
        await uploadOne(file, accountId, parentId, (loaded) => {
          const delta = Math.max(0, loaded - lastLoaded)
          lastLoaded = loaded
          setUpload((prev) => (prev ? { ...prev, uploadedBytes: prev.uploadedBytes + delta } : prev))
        })
        uploaded += 1
        completed += 1
        setUpload((prev) => (prev ? { ...prev, completedFiles: completed } : prev))
      }
      setNotice(`Uploaded ${uploaded} file${uploaded === 1 ? '' : 's'} from the folder.`)
      await Promise.all([loadItems(), refreshAccounts()])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setUpload(null)
      if (directoryInput.current) directoryInput.current.value = ''
    }
  }

  const refreshQuotas = async () => {
    setBusyId('quotas')
    try {
      await Promise.all(
        accounts.map((account) =>
          fetch(`/api/accounts/${account.id}`, { method: 'POST' }).catch(() => null),
        ),
      )
      await refreshAccounts()
      setNotice('Storage figures refreshed.')
    } finally {
      setBusyId(null)
    }
  }

  const disconnectAccount = async (account: PublicAccount) => {
    if (
      !window.confirm(
        `Disconnect ${account.email}? Files stay in Google Drive; only this app's access is removed.`,
      )
    ) {
      return
    }
    setBusyId(account.id)
    try {
      await mutate(`/api/accounts/${account.id}`, { method: 'DELETE' })
      setNotice(`${account.email} disconnected.`)
      setCrumbs([])
      await Promise.all([refreshAccounts(), loadItems()])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusyId(null)
    }
  }

  const signOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.replace('/login')
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">OmniDrive</h1>
          <p className="mt-1 text-sm text-slate-500">
            One window across every Google Drive you connect.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {accounts.length} account{accounts.length === 1 ? '' : 's'} · {formatBytes(totals.usage)} used
            {totals.known > 0 ? ` of ${formatBytes(totals.limit)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshQuotas}
            disabled={accounts.length === 0 || busyId === 'quotas'}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            {busyId === 'quotas' ? 'Refreshing…' : 'Refresh storage'}
          </button>
          <a
            href="/api/google/connect"
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Add Google account
          </a>
          <button
            type="button"
            onClick={signOut}
            className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:text-slate-800"
          >
            Sign out
          </button>
        </div>
      </header>

      {!ready && issues.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">Setup needs attention</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-700">
            Follow README.md → Setup, then restart the app.
          </p>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-600">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span className="break-words">{error}</span>
          <button type="button" onClick={() => setError('')} className="text-red-500">
            Dismiss
          </button>
        </div>
      )}

      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((account) => {
          const pct =
            account.quotaLimit && account.quotaUsage !== null
              ? Math.min(100, Math.round((account.quotaUsage / account.quotaLimit) * 100))
              : 0
          return (
            <div key={account.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{account.email}</p>
                  <p className="truncate text-xs text-slate-400">
                    {account.displayName || 'Google account'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => disconnectAccount(account)}
                  disabled={busyId === account.id}
                  className="shrink-0 text-xs text-slate-400 hover:text-red-600 disabled:opacity-40"
                >
                  Disconnect
                </button>
              </div>

              {account.status === 'reauth' && (
                <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-700">
                  Access expired. Reconnect to keep using this account.
                </p>
              )}

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {formatBytes(account.quotaUsage)} of {account.quotaLimit ? formatBytes(account.quotaLimit) : 'unknown'}
              </p>
            </div>
          )
        })}
        {accounts.length > 0 && (
          <a
            href="/api/google/connect"
            className="flex min-h-[136px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center hover:border-indigo-300"
          >
            <span className="text-sm font-medium text-slate-700">Add another Google account</span>
            <span className="mt-1 text-xs text-slate-400">
              Choose &quot;Use another account&quot; in Google&apos;s account picker
            </span>
          </a>
        )}
      </section>

      {accounts.length === 0 && (
        <div className="mb-6 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-lg font-medium text-slate-800">Connect your first Google Drive</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Sign in with each Google account. Every drive shows up in the same file list, and new
            uploads go to whichever account has the most free space.
          </p>
          <a
            href="/api/google/connect"
            className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Connect Google account
          </a>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-1 text-sm">
            {crumbs.length > 0 && (
              <button
                type="button"
                onClick={() => goToCrumb(crumbs.length - 2)}
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => goToCrumb(-1)}
              className={`rounded-md px-2 py-1 ${
                crumbs.length === 0 ? 'font-medium text-slate-800' : 'text-indigo-600 hover:bg-indigo-50'
              }`}
            >
              All drives
            </button>
            {crumbs.map((crumb, index) => (
              <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => goToCrumb(index)}
                  className={`max-w-[160px] truncate rounded-md px-2 py-1 ${
                    index === crumbs.length - 1
                      ? 'font-medium text-slate-800'
                      : 'text-indigo-600 hover:bg-indigo-50'
                  }`}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
            {searching && <span className="ml-2 text-xs text-slate-400">search results</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search every drive…"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 sm:w-56"
            />
            {accounts.length > 1 && crumbs.length === 0 && !searching && (
              <select
                value={targetRootId}
                onChange={(event) => setRootTarget(event.target.value)}
                title="Where new folders and uploads go"
                className="max-w-[220px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-600"
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.email}
                  </option>
                ))}
              </select>
            )}
            {accounts.length > 0 && !searching && (
              <button
                type="button"
                onClick={createFolder}
                disabled={busyId === 'new-folder'}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                New folder
              </button>
            )}
            <button
              type="button"
              onClick={() => directoryInput.current?.click()}
              disabled={upload !== null || accounts.length === 0}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              Upload folder
            </button>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={upload !== null || accounts.length === 0}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {upload ? 'Uploading…' : 'Upload files'}
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => void uploadFiles(event.target.files)}
            />
            <input
              ref={directoryInput}
              type="file"
              multiple
              className="hidden"
              {...directoryAttributes}
              onChange={(event) => void uploadDirectory(event.target.files)}
            />
          </div>
        </div>

        {upload && (
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Uploading {upload.completedFiles} of {upload.totalFiles} file
                {upload.totalFiles === 1 ? '' : 's'}
              </span>
              <span>{uploadPercent}%</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading files…</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            {searching
              ? 'No files matched that search.'
              : accounts.length === 0
                ? 'Connect an account to see files here.'
                : 'This folder is empty.'}
          </div>
        ) : (
          <FileList
            items={items}
            accounts={accounts}
            showAccount={crumbs.length === 0 || searching}
            busyId={busyId}
            onOpen={openFolder}
            onRename={renameItem}
            onTrash={trashItem}
            onTransfer={transferItem}
          />
        )}

        {crumbs.length > 0 && !searching && (
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">
            Viewing {currentAccount.accountEmail}
          </p>
        )}
      </section>
    </main>
  )
}
