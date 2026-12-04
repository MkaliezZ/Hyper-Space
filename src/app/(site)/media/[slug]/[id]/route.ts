import { basename, resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { relationId } from '@/lib/access'
import { spacePayload } from '@/lib/payload'
import { visibleMedia } from '@/lib/publication'

export const dynamic = 'force-dynamic'
const notFound = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })

export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const mediaId = relationId(id)
  if (!mediaId) return notFound()
  const media = await visibleMedia(await spacePayload(), slug, mediaId)
  if (!media?.filename || !media.mimeType || basename(media.filename) !== media.filename) return notFound()
  try {
    const data = await readFile(/* turbopackIgnore: true */ resolve(process.env.HYPER_SPACE_MEDIA_DIR ?? '.local/media', media.filename))
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': media.mimeType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return notFound()
    throw error
  }
}
