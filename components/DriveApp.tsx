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
    <main className="od-shell">
      <header className="od-panel mb-4 overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- local brand asset, no remote optimization needed */}
              <img
                src="/logo.png"
                alt=""
                aria-hidden="true"
                className="h-12 w-auto max-w-[min(220px,60vw)] object-contain sm:h-14"
              />
              <span className="text-2xl font-extrabold tracking-tight text-[var(--od-text)] sm:text-3xl">OmniDrive</span>
            </div>
            <p className="od-kicker mt-5 mb-2">Unified Drive Control</p>
            <p className="max-w-2xl text-sm leading-6 text-[var(--od-muted)] sm:text-base">
              Browse, search, upload, and move files across every connected Google Drive from one screen.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="od-pill">{accounts.length} account{accounts.length === 1 ? '' : 's'}</span>
              <span className="od-pill">{formatBytes(totals.usage)} used{totals.known > 0 ? ` / ${formatBytes(totals.limit)}` : ''}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:w-[420px]">
            <button
              type="button"
              onClick={refreshQuotas}
              disabled={accounts.length === 0 || busyId === 'quotas'}
              className="od-btn"
            >
              {busyId === 'quotas' ? 'Refreshing…' : 'Refresh storage'}
            </button>
            <a href="/api/google/connect" className="od-btn-primary">
              Add account
            </a>
            <button type="button" onClick={signOut} className="od-btn">
              Sign out
            </button>
          </div>
        </div>
      </header>

      {!ready && issues.length > 0 && (
        <div className="od-notice od-notice-warn">
          <div>
            <p className="font-semibold">Setup needs attention</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-90">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {notice && (
        <div className="od-notice od-notice-info" role="status">
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}

      {error && (
        <div className="od-notice od-notice-error" role="alert">
          <p className="break-words">{error}</p>
          <button type="button" onClick={() => setError('')}>Dismiss</button>
        </div>
      )}

      <section className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {accounts.map((account) => {
          const pct =
            account.quotaLimit && account.quotaUsage !== null
              ? Math.min(100, Math.round((account.quotaUsage / account.quotaLimit) * 100))
              : 0
          return (
            <article key={account.id} className="od-panel p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--od-text)]">{account.email}</p>
                  <p className="truncate text-xs text-[var(--od-muted)]">
                    {account.displayName || 'Google account'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => disconnectAccount(account)}
                  disabled={busyId === account.id}
                  className="od-btn-ghost shrink-0 text-xs"
                >
                  Disconnect
                </button>
              </div>

              {account.status === 'reauth' && (
                <p className="mt-3 rounded-lg border border-[rgba(243,201,105,0.3)] bg-[rgba(243,201,105,0.1)] px-3 py-2 text-xs text-[#ffe7b0]">
                  Access expired. Reconnect to keep using this account.
                </p>
              )}

              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[var(--od-teal)] to-[var(--od-gold)]"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[var(--od-muted)]">
                <span>{formatBytes(account.quotaUsage)} of {account.quotaLimit ? formatBytes(account.quotaLimit) : 'unknown'}</span>
                <span className="font-mono text-[var(--od-dim)]">{account.quotaLimit ? `${pct}%` : '—'}</span>
              </div>
            </article>
          )
        })}
        {accounts.length > 0 && (
          <a
            href="/api/google/connect"
            className="od-panel flex min-h-[148px] flex-col items-center justify-center border-dashed border-[rgba(65,209,199,0.35)] p-5 text-center transition hover:border-[rgba(65,209,199,0.65)] hover:bg-[rgba(65,209,199,0.04)]"
          >
            <span className="text-sm font-semibold text-[var(--od-text)]">Add another Google account</span>
            <span className="mt-2 max-w-[18rem] text-xs leading-5 text-[var(--od-muted)]">
              Connect more drives and manage them as one unified workspace.
            </span>
          </a>
        )}
      </section>

      {accounts.length === 0 && (
        <div className="od-panel od-empty mb-4">
          <p className="od-kicker mb-3">Get Started</p>
          <h2>Connect your first Google Drive</h2>
          <p>
            Add one or more Google accounts. Files, folders, search, and uploads will appear in a single unified workspace.
          </p>
          <a href="/api/google/connect" className="od-btn-primary mt-6 inline-flex px-5 py-3">
            Connect Google account
          </a>
        </div>
      )}

      <section className="od-panel overflow-hidden">
        <div className="border-b border-[var(--od-line)] p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1 text-sm">
                {crumbs.length > 0 && (
                  <button type="button" onClick={() => goToCrumb(crumbs.length - 2)} className="od-btn-ghost mr-1 px-2">
                    Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => goToCrumb(-1)}
                  className={crumbs.length === 0 ? 'rounded-md px-2 py-1 font-semibold text-[var(--od-text)]' : 'rounded-md px-2 py-1 text-[var(--od-teal)] hover:bg-white/5'}
                >
                  All drives
                </button>
                {crumbs.map((crumb, index) => (
                  <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                    <span className="text-[var(--od-dim)]">/</span>
                    <button
                      type="button"
                      onClick={() => goToCrumb(index)}
                      className={`max-w-[160px] truncate rounded-md px-2 py-1 ${
                        index === crumbs.length - 1 ? 'font-semibold text-[var(--od-text)]' : 'text-[var(--od-teal)] hover:bg-white/5'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </span>
                ))}
                {searching && <span className="od-pill ml-1">Search results</span>}
              </div>
              <p className="mt-2 text-xs text-[var(--od-muted)]">
                {searching ? 'Searching across every connected account.' : crumbs.length > 0 ? `Viewing ${currentAccount.accountEmail}` : 'Merged view of all connected accounts.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:flex xl:flex-wrap xl:justify-end">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search every drive…"
                className="od-input sm:col-span-2 xl:w-72"
                aria-label="Search files across all drives"
              />
              {accounts.length > 1 && crumbs.length === 0 && !searching && (
                <select
                  value={targetRootId}
                  onChange={(event) => setRootTarget(event.target.value)}
                  title="Where new folders and uploads go"
                  className="od-input xl:w-64"
                  aria-label="Target account for new items"
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.email}
                    </option>
                  ))}
                </select>
              )}
              {accounts.length > 0 && !searching && (
                <button type="button" onClick={createFolder} disabled={busyId === 'new-folder'} className="od-btn">
                  New folder
                </button>
              )}
              <button type="button" onClick={() => directoryInput.current?.click()} disabled={upload !== null || accounts.length === 0} className="od-btn">
                Upload folder
              </button>
              <button type="button" onClick={() => fileInput.current?.click()} disabled={upload !== null || accounts.length === 0} className="od-btn-primary">
                {upload ? 'Uploading…' : 'Upload files'}
              </button>
              <input ref={fileInput} type="file" multiple className="hidden" onChange={(event) => void uploadFiles(event.target.files)} />
              <input ref={directoryInput} type="file" multiple className="hidden" {...directoryAttributes} onChange={(event) => void uploadDirectory(event.target.files)} />
            </div>
          </div>
        </div>

        {upload && (
          <div className="border-b border-[var(--od-line)] px-4 py-3 sm:px-5">
            <div className="flex items-center justify-between gap-3 text-xs text-[var(--od-muted)]">
              <span>
                Uploading {upload.completedFiles} of {upload.totalFiles} file{upload.totalFiles === 1 ? '' : 's'}
              </span>
              <span className="font-mono text-[var(--od-teal)]">{uploadPercent}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadPercent}>
              <div className="h-full rounded-full bg-gradient-to-r from-[var(--od-teal)] via-[#59e0b8] to-[var(--od-gold)] transition-all duration-200" style={{ width: `${uploadPercent}%` }} />
            </div>
          </div>
        )}

        {loading ? (
          <div className="od-empty">
            <p className="od-kicker mb-2">Loading</p>
            <p>Fetching files…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="od-empty">
            <p className="od-kicker mb-2">{searching ? 'No results' : 'Empty'}</p>
            <h2>{searching ? 'Nothing matched that search' : accounts.length === 0 ? 'No drives connected' : 'This folder is empty'}</h2>
            <p>
              {searching
                ? 'Try a different name or clear the search.'
                : accounts.length === 0
                  ? 'Connect a Google account to start browsing files.'
                  : 'Upload files, upload a folder, or create a new folder here.'}
            </p>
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
      </section>
    </main>
  )
}
