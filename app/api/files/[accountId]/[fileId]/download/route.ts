import { errorMessage } from '@/lib/env'
import { downloadResponse, getFile, requireAccount } from '@/lib/google'

type RouteParams = { params: Promise<{ accountId: string; fileId: string }> }

function contentDisposition(name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'")
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export async function GET(request: Request, { params }: RouteParams) {
  const { accountId, fileId } = await params
  try {
    const account = await requireAccount(accountId)
    const file = await getFile(account, fileId)
    const range = request.headers.get('range')
    const upstream = await downloadResponse(account, file, range)

    if (!upstream.ok) {
      return new Response(await upstream.text(), { status: upstream.status })
    }

    const headers = new Headers()
    headers.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream')
    headers.set('Content-Disposition', contentDisposition(file.name))
    headers.set('Accept-Ranges', 'bytes')
    for (const name of ['content-length', 'content-range']) {
      const value = upstream.headers.get(name)
      if (value) headers.set(name, value)
    }

    return new Response(upstream.body, { status: upstream.status, headers })
  } catch (error) {
    return new Response(errorMessage(error), { status: 500 })
  }
}
