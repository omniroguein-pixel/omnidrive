import { isFolder, isGoogleNative, type DriveFile } from './google'
import type { Item } from './types'

export type { Item } from './types'

export function toItem(file: DriveFile, account: { id: string; email: string }): Item {
  return {
    id: file.id,
    accountId: account.id,
    accountEmail: account.email,
    name: file.name,
    mimeType: file.mimeType,
    isFolder: isFolder(file),
    isGoogleNative: isGoogleNative(file),
    size: file.size ? Number(file.size) : null,
    createdTime: file.createdTime ?? null,
    modifiedTime: file.modifiedTime ?? null,
    thumbnailLink: file.thumbnailLink ?? null,
    webViewLink: file.webViewLink ?? null,
    parents: file.parents ?? [],
  }
}
