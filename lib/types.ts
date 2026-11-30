export type PublicAccount = {
  id: string
  email: string
  displayName: string
  quotaLimit: number | null
  quotaUsage: number | null
  quotaCheckedAt: string | null
  status: string
  createdAt: string
}

export type Item = {
  id: string
  accountId: string
  accountEmail: string
  name: string
  mimeType: string
  isFolder: boolean
  isGoogleNative: boolean
  size: number | null
  createdTime: string | null
  modifiedTime: string | null
  thumbnailLink: string | null
  webViewLink: string | null
  parents: string[]
}
