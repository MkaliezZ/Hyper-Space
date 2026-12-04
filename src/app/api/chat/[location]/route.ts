import { relationId } from '@/lib/access'
import { chatError, chatLocation, recentMessages, sendMessage } from '@/lib/chat'
import { spacePayload } from '@/lib/payload'
import { actorRequest } from '@/lib/publication'

type Params = { params: Promise<{ location: string }> }

export async function GET(request: Request, { params }: Params) {
  try {
    const location = chatLocation((await params).location)
    const req = await actorRequest(await spacePayload(), request.headers)
    const before = relationId(new URL(request.url).searchParams.get('before'))
    const messages = await recentMessages(req, location, before)
    return Response.json({ messages }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return chatError(error) }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const site = request.headers.get('sec-fetch-site')
    if (site === 'cross-site') return new Response(null, { status: 403 })
    const location = chatLocation((await params).location)
    const req = await actorRequest(await spacePayload(), request.headers)
    const message = await sendMessage(req, location, request)
    return Response.json({ message }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return chatError(error) }
}
