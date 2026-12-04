import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { relationId } from '@/lib/access'
import { chatError } from '@/lib/chat'
import { spacePayload } from '@/lib/payload'
import { actorRequest } from '@/lib/publication'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = relationId((await params).id)
    if (!id) return new Response(null, { status: 404 })
    const req = await actorRequest(await spacePayload(), request.headers)
    const audio = await req.payload.findByID({
      collection: 'messages', id, req, user: req.user, overrideAccess: false, disableErrors: true, depth: 0,
    })
    if (!audio?.filename || !audio.mimeType || audio.kind !== 'voice' || basename(audio.filename) !== audio.filename) {
      return new Response(null, { status: 404 })
    }
    const data = await readFile(/* turbopackIgnore: true */ resolve(process.env.HYPER_SPACE_VOICE_DIR ?? '.local/voice', audio.filename))
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': audio.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch (error) { return chatError(error) }
}
