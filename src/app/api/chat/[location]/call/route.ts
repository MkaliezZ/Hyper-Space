import { AccessToken, TrackSource } from 'livekit-server-sdk'
import { chatAccess, chatError, chatLocation } from '@/lib/chat'
import { spacePayload } from '@/lib/payload'
import { actorRequest } from '@/lib/publication'
import { roomName, voiceIdentity } from '@/lib/voice-room'

export async function POST(request: Request, { params }: { params: Promise<{ location: string }> }) {
  try {
    if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
    const location = chatLocation((await params).location)
    const req = await actorRequest(await spacePayload(), request.headers)
    const organization = await chatAccess(req, location)
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env
    if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
      return Response.json({ error: '语音通话服务尚未配置。' }, { status: 503 })
    }
    const user = req.user!
    const room = roomName(organization, location)
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: voiceIdentity(user.id), name: user.name, ttl: '2m',
    })
    token.addGrant({
      roomJoin: true, room, canSubscribe: true, canPublish: true,
      canPublishSources: [TrackSource.MICROPHONE], canPublishData: false,
    })
    return Response.json({ url: LIVEKIT_URL, token: await token.toJwt() }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return chatError(error) }
}
