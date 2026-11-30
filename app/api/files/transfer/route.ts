import { NextResponse } from 'next/server'
import { errorMessage } from '@/lib/env'
import {
  copyFile,
  downloadResponse,
  exportMimeType,
  getFile,
  isFolder,
  isGoogleNative,
  moveFile,
  requireAccount,
  trashFile,
  uploadStream,
} from '@/lib/google'

function withExportExtension(name: string, mimeType: string): string {
  if (/\.[a-z0-9]{2,5}$/i.test(name)) return name
  if (mimeType === 'application/pdf') return `${name}.pdf`
  if (mimeType.endsWith('spreadsheetml.sheet')) return `${name}.xlsx`
  if (mimeType.endsWith('presentationml.presentation')) return `${name}.pptx`
  return name
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      sourceAccountId?: string
      fileId?: string
      targetAccountId?: string
      parentId?: string
      mode?: string
    }
    if (!body.sourceAccountId || !body.fileId || !body.targetAccountId) {
      return NextResponse.json(
        { error: 'sourceAccountId, fileId and targetAccountId are required' },
        { status: 400 },
      )
    }

    const mode = body.mode === 'move' ? 'move' : 'copy'
    const parentId = body.parentId || 'root'
    const source = await requireAccount(body.sourceAccountId)
    const target = await requireAccount(body.targetAccountId)

    if (source.id === target.id) {
      if (mode === 'move') {
        const file = await getFile(source, body.fileId)
        const oldParent = file.parents?.[0]
        if (!oldParent) throw new Error('This item has no parent folder, so it cannot be moved')
        await moveFile(source, body.fileId, parentId, oldParent)
      } else {
        await copyFile(source, body.fileId, parentId)
      }
      return NextResponse.json({ ok: true, mode })
    }

    const file = await getFile(source, body.fileId)
    if (isFolder(file)) {
      throw new Error('Moving folders across accounts is not supported yet')
    }

    const native = isGoogleNative(file)
    const mimeType = native ? exportMimeType(file.mimeType) : file.mimeType
    const name = native ? withExportExtension(file.name, mimeType) : file.name
    const size = native ? undefined : Number(file.size) || undefined

    const download = await downloadResponse(source, file, null)
    if (!download.ok || !download.body) {
      throw new Error(`Could not read the source file (${download.status})`)
    }

    await uploadStream(target, { name, mimeType, parentId, size }, download.body)
    if (mode === 'move') await trashFile(source, body.fileId)

    return NextResponse.json({ ok: true, mode })
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 })
  }
}
