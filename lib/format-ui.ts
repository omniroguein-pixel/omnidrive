import type { Item } from './types'

export function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function fileBadge(item: Item): string {
  if (item.isFolder) return 'Folder'
  if (item.isGoogleNative) {
    if (item.mimeType.includes('spreadsheet')) return 'Sheet'
    if (item.mimeType.includes('presentation')) return 'Slides'
    if (item.mimeType.includes('document')) return 'Doc'
    return 'Google'
  }
  const extension = item.name.split('.').pop()
  return extension && extension.length <= 5 && extension !== item.name
    ? extension.toUpperCase()
    : 'File'
}
