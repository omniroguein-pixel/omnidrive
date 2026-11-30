import { decryptToken, encryptToken } from './crypto'
import {
  getAccount,
  saveAccessToken,
  saveQuota,
  setAccountStatus,
  upsertAccount,
  type AccountRow,
} from './db'
import { hasEnv, requireEnv } from './env'

const DRIVE = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'

export const FOLDER_MIME = 'application/vnd.google-apps.folder'

const FILE_FIELDS =
  'id,name,mimeType,size,createdTime,modifiedTime,thumbnailLink,iconLink,webViewLink,parents,shortcutDetails'

export type DriveFile = {
  id: string
  name: string
  mimeType: string
  size?: string
  createdTime?: string
  modifiedTime?: string
  thumbnailLink?: string
  iconLink?: string
  webViewLink?: string
  parents?: string[]
  shortcutDetails?: { targetId: string; targetMimeType: string }
}

export type DriveAbout = {
  user: { emailAddress: string; displayName: string; permissionId: string }
  storageQuota?: { limit?: string; usage?: string }
}

export function googleConfigured(): boolean {
  return hasEnv('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')
}

export function isFolder(file: Pick<DriveFile, 'mimeType'>): boolean {
  return file.mimeType === FOLDER_MIME
}

export function isGoogleNative(file: Pick<DriveFile, 'mimeType'>): boolean {
  return file.mimeType.startsWith('application/vnd.google-apps.')
}

export function exportMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'application/vnd.google-apps.spreadsheet':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case 'application/vnd.google-apps.presentation':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    case 'application/vnd.google-apps.drawing':
      return 'image/png'
    default:
      return 'application/pdf'
  }
}

export function redirectUri(origin: string): string {
  return `${origin}/api/google/callback`
}

export function buildAuthUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: requireEnv('GOOGLE_CLIENT_ID'),
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: DRIVE_SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

type TokenResponse = {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope: string
}

async function tokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error(`Google token endpoint: ${await res.text()}`)
  return (await res.json()) as TokenResponse
}

export async function exchangeCode(code: string, origin: string): Promise<TokenResponse> {
  return tokenRequest(
    new URLSearchParams({
      code,
      client_id: requireEnv('GOOGLE_CLIENT_ID'),
      client_secret: requireEnv('GOOGLE_CLIENT_SECRET'),
      redirect_uri: redirectUri(origin),
      grant_type: 'authorization_code',
    }),
  )
}

export async function fetchAbout(accessToken: string): Promise<DriveAbout> {
  const params = new URLSearchParams({ fields: 'user(emailAddress,displayName,permissionId),storageQuota(limit,usage)' })
  const res = await fetch(`${DRIVE}/about?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`Drive about: ${await res.text()}`)
  return (await res.json()) as DriveAbout
}

export async function connectAccount(tokens: TokenResponse): Promise<string> {
  const about = await fetchAbout(tokens.access_token)
  return upsertAccount({
    email: about.user.emailAddress,
    googleId: about.user.permissionId,
    displayName: about.user.displayName,
    scope: tokens.scope || DRIVE_SCOPE,
    refreshTokenEnc: tokens.refresh_token ? encryptToken(tokens.refresh_token) : undefined,
    accessTokenEnc: encryptToken(tokens.access_token),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    quotaLimit: about.storageQuota?.limit ? Number(about.storageQuota.limit) : null,
    quotaUsage: about.storageQuota?.usage ? Number(about.storageQuota.usage) : null,
  })
}

async function refreshAccessToken(account: AccountRow): Promise<string> {
  const refreshToken = decryptToken(account.refresh_token_enc)
  let tokens: TokenResponse
  try {
    tokens = await tokenRequest(
      new URLSearchParams({
        client_id: requireEnv('GOOGLE_CLIENT_ID'),
        client_secret: requireEnv('GOOGLE_CLIENT_SECRET'),
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    )
  } catch (error) {
    await setAccountStatus(account.id, 'reauth')
    throw new Error(`Google rejected the saved token for ${account.email}. Reconnect this account. (${String(error)})`)
  }

  await saveAccessToken(
    account.id,
    encryptToken(tokens.access_token),
    new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    tokens.scope,
  )
  return tokens.access_token
}

export async function accessTokenFor(account: AccountRow): Promise<string> {
  const expiresAt = account.access_token_expires_at ? Date.parse(account.access_token_expires_at) : 0
  if (account.access_token_enc && expiresAt > Date.now() + 60_000) {
    return decryptToken(account.access_token_enc)
  }
  return refreshAccessToken(account)
}

export async function requireAccount(id: string): Promise<AccountRow> {
  const account = await getAccount(id)
  if (!account) throw new Error('Drive account not found')
  return account
}

async function driveJson<T>(account: AccountRow, path: string, init?: RequestInit): Promise<T> {
  const token = await accessTokenFor(account)
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${token}`)
  const res = await fetch(`${DRIVE}${path}`, { ...init, headers })
  if (!res.ok) throw new Error(`Drive API ${res.status}: ${await res.text()}`)
  return (await res.json()) as T
}

export async function listFolder(account: AccountRow, folderId: string): Promise<DriveFile[]> {
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: `files(${FILE_FIELDS})`,
    pageSize: '1000',
    orderBy: 'folder,name_natural',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })
  const data = await driveJson<{ files?: DriveFile[] }>(account, `/files?${params.toString()}`)
  return data.files ?? []
}

export async function searchFiles(account: AccountRow, term: string, limit = 50): Promise<DriveFile[]> {
  const escaped = term.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  const params = new URLSearchParams({
    q: `name contains '${escaped}' and trashed = false`,
    fields: `files(${FILE_FIELDS})`,
    pageSize: String(limit),
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  })
  const data = await driveJson<{ files?: DriveFile[] }>(account, `/files?${params.toString()}`)
  return data.files ?? []
}

export async function getFile(account: AccountRow, fileId: string): Promise<DriveFile> {
  return driveJson<DriveFile>(account, `/files/${fileId}?fields=${FILE_FIELDS}&supportsAllDrives=true`)
}

export async function createFolder(account: AccountRow, parentId: string, name: string): Promise<DriveFile> {
  return driveJson<DriveFile>(account, `/files?fields=${FILE_FIELDS}&supportsAllDrives=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
  })
}

export async function renameFile(account: AccountRow, fileId: string, name: string): Promise<DriveFile> {
  return driveJson<DriveFile>(account, `/files/${fileId}?fields=${FILE_FIELDS}&supportsAllDrives=true`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function trashFile(account: AccountRow, fileId: string): Promise<void> {
  await driveJson<DriveFile>(account, `/files/${fileId}?fields=id&supportsAllDrives=true`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  })
}

export async function copyFile(
  account: AccountRow,
  fileId: string,
  parentId: string,
  name?: string,
): Promise<DriveFile> {
  return driveJson<DriveFile>(account, `/files/${fileId}/copy?fields=${FILE_FIELDS}&supportsAllDrives=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parents: [parentId], ...(name ? { name } : {}) }),
  })
}

export async function moveFile(
  account: AccountRow,
  fileId: string,
  newParentId: string,
  oldParentId: string,
): Promise<DriveFile> {
  const params = new URLSearchParams({
    addParents: newParentId,
    removeParents: oldParentId,
    fields: FILE_FIELDS,
    supportsAllDrives: 'true',
  })
  return driveJson<DriveFile>(account, `/files/${fileId}?${params.toString()}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
}

export async function downloadResponse(
  account: AccountRow,
  file: DriveFile,
  range: string | null,
): Promise<Response> {
  const token = await accessTokenFor(account)
  if (isGoogleNative(file)) {
    const params = new URLSearchParams({ mimeType: exportMimeType(file.mimeType) })
    return fetch(`${DRIVE}/files/${file.id}/export?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (range) headers.Range = range
  return fetch(`${DRIVE}/files/${file.id}?alt=media&supportsAllDrives=true`, { headers })
}

export async function startResumableUpload(
  account: AccountRow,
  meta: { name: string; mimeType?: string; parentId?: string; size?: number; origin?: string },
): Promise<string> {
  const token = await accessTokenFor(account)
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': meta.mimeType || 'application/octet-stream',
  }
  if (meta.size && meta.size > 0) headers['X-Upload-Content-Length'] = String(meta.size)
  if (meta.origin) headers.Origin = meta.origin

  const res = await fetch(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=${FILE_FIELDS}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: meta.name,
      ...(meta.mimeType ? { mimeType: meta.mimeType } : {}),
      parents: [meta.parentId || 'root'],
    }),
  })
  if (!res.ok) throw new Error(`Drive upload init ${res.status}: ${await res.text()}`)
  const location = res.headers.get('location')
  if (!location) throw new Error('Drive upload init returned no session URL')
  return location
}

export async function uploadStream(
  account: AccountRow,
  meta: { name: string; mimeType?: string; parentId?: string; size?: number },
  body: ReadableStream<Uint8Array>,
): Promise<DriveFile> {
  const uploadUrl = await startResumableUpload(account, meta)
  const headers: Record<string, string> = { 'Content-Type': meta.mimeType || 'application/octet-stream' }
  if (meta.size && meta.size > 0) headers['Content-Length'] = String(meta.size)
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers,
    body,
    duplex: 'half',
  } as unknown as RequestInit)
  if (!res.ok) throw new Error(`Drive upload ${res.status}: ${await res.text()}`)
  return (await res.json()) as DriveFile
}

export async function revokeToken(account: AccountRow): Promise<void> {
  try {
    const refreshToken = decryptToken(account.refresh_token_enc)
    await fetch(`${REVOKE_ENDPOINT}?token=${encodeURIComponent(refreshToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
  } catch {
    // Revoking is best-effort; the local row is removed regardless.
  }
}

export async function refreshQuota(account: AccountRow): Promise<void> {
  const token = await accessTokenFor(account)
  const about = await fetchAbout(token)
  await saveQuota(
    account.id,
    about.storageQuota?.limit ? Number(about.storageQuota.limit) : null,
    about.storageQuota?.usage ? Number(about.storageQuota.usage) : null,
  )
}
