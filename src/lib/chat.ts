import { createHash } from 'node:crypto'
import { APIError, type PayloadRequest } from 'payload'
import { canUseLocation, getLocation, relationId } from './access'
import type { Message } from '@/payload-types'

const limit = 50
const voiceLimit = 3 * 1024 * 1024
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const voiceTypes = new Map([['audio/webm', 'webm'], ['audio/ogg', 'ogg'], ['audio/mp4', 'm4a']])

export type ChatMessage = Pick<Message, 'id' | 'kind' | 'text' | 'senderName' | 'createdAt'> & { mine: boolean }

export function chatLocation(value: string) {
  const id = relationId(value)
  if (!id) throw new APIError('场所不存在。', 404)
  return id
}

export async function chatAccess(req: PayloadRequest, locationId: number) {
  const location = await getLocation(req, locationId)
  const organization = relationId(location.organization)!
  if (!req.user || !(await canUseLocation(req, organization, locationId))) {
    throw new APIError('只有该场所的有效成员可使用员工频道。', 403)
  }
  return organization
}

function view(message: Message, user: number): ChatMessage {
  return {
    id: message.id, kind: message.kind, senderName: message.senderName, text: message.text,
    createdAt: message.createdAt, mine: relationId(message.sender) === user,
  }
}

// The scoped POST and SSE pattern follows Hyper Campus docs/M1-SOCIAL.md. Each read
// verifies current membership; the browser receives only a message projection.
export async function recentMessages(req: PayloadRequest, locationId: number, before?: number) {
  await chatAccess(req, locationId)
  const { docs } = await req.payload.find({
    collection: 'messages', req, user: req.user, overrideAccess: false, depth: 0, limit, sort: '-id',
    where: { location: { equals: locationId }, ...(before && { id: { less_than: before } }) },
  })
  return docs.reverse().map((message) => view(message, req.user!.id))
}

function validContainer(type: string, bytes: Buffer) {
  if (type === 'audio/webm') return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  if (type === 'audio/ogg') return bytes.subarray(0, 4).toString('ascii') === 'OggS'
  return bytes.subarray(4, 8).toString('ascii') === 'ftyp'
}

export async function sendMessage(req: PayloadRequest, locationId: number, request: Request) {
  const organization = await chatAccess(req, locationId)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isFinite(size) || size < 1 || size > voiceLimit + 32768) throw new APIError('消息超出大小限制。', 413)
  const form = await request.formData().catch(() => { throw new APIError('消息格式无效。', 400) })
  const requestId = form.get('requestId')
  const rawText = form.get('text')
  const text = typeof rawText === 'string' ? rawText.trim() : ''
  const voice = form.get('voice')
  if (typeof requestId !== 'string' || !uuid.test(requestId) || text.length > 2000 || Boolean(voice) === Boolean(text)) {
    throw new APIError('请发送文字或一段语音。', 400)
  }

  let file: { data: Buffer; size: number; mimetype: string; name: string } | undefined
  if (voice) {
    if (!(voice instanceof File) || !voice.size || voice.size > voiceLimit) throw new APIError('语音大小必须在 3 MB 以内。', 413)
    const mimetype = voice.type.split(';', 1)[0]
    const extension = voiceTypes.get(mimetype)
    const data = Buffer.from(await voice.arrayBuffer())
    if (!extension || !validContainer(mimetype, data)) throw new APIError('不支持这种语音格式。', 415)
    file = { data, size: voice.size, mimetype, name: 'voice-' + organization + '-' + locationId + '-' + req.user!.id + '-' + requestId + '.' + extension }
  }

  const sender = req.user!
  const hash = createHash('sha256').update(file?.data ?? text).update(file ? 'voice' : 'text').digest('hex')
  const where = { location: { equals: locationId }, sender: { equals: sender.id }, requestId: { equals: requestId } }
  async function existing() {
    const { docs } = await req.payload.find({
      collection: 'messages', req, overrideAccess: true, depth: 0, limit: 1,
      where, showHiddenFields: true,
    })
    const message = docs[0]
    if (message && message.requestHash !== hash) throw new APIError('此消息编号已使用。', 409)
    return message
  }

  const prior = await existing()
  if (prior) return view(prior, sender.id)
  try {
    const message = await req.payload.create({
      collection: 'messages', req, overrideAccess: true, file, depth: 0,
      data: {
        organization, location: locationId, sender: sender.id, senderName: sender.name,
        requestId, requestHash: hash, kind: file ? 'voice' : 'text', text: file ? null : text,
      },
    })
    return view(message, sender.id)
  } catch (error) {
    const wonRace = await existing()
    if (wonRace) return view(wonRace, sender.id)
    throw error
  }
}

export function chatError(error: unknown) {
  if (error instanceof APIError) return Response.json({ error: error.message }, { status: error.status })
  console.error(error)
  return Response.json({ error: '员工频道暂不可用。' }, { status: 500 })
}
