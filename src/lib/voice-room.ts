import { RoomServiceClient } from 'livekit-server-sdk'
import type { CollectionAfterChangeHook } from 'payload'
import { relationId } from './access'
import type { Membership } from '@/payload-types'

export const roomName = (organization: number, location: number) => 'hs-' + organization + '-' + location
export const voiceIdentity = (user: number) => 'user-' + user

export const disconnectFormerMembers: CollectionAfterChangeHook<Membership> = async ({ doc, previousDoc, operation, req }) => {
  if (operation !== 'update' || !previousDoc?.active || (doc.active && doc.role === 'owner')) return doc
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) return doc

  const organization = relationId(doc.organization)!
  const oldLocations = previousDoc.role === 'owner'
    ? (await req.payload.find({
        collection: 'locations', req, overrideAccess: true, depth: 0, pagination: false,
        where: { organization: { equals: organization } },
      })).docs.map((location) => location.id)
    : (previousDoc.locations ?? []).map(relationId)
  const kept = new Set(doc.active ? (doc.locations ?? []).map(relationId) : [])
  const host = new URL(LIVEKIT_URL)
  if (host.protocol === 'ws:') host.protocol = 'http:'
  else if (host.protocol === 'wss:') host.protocol = 'https:'
  const livekit = new RoomServiceClient(host.href, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { requestTimeout: 3 })

  await Promise.all(oldLocations.filter((id): id is number => Boolean(id && !kept.has(id))).map(async (id) => {
    try {
      await livekit.removeParticipant(roomName(organization, id), voiceIdentity(relationId(doc.user)!))
    } catch (error) {
      if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 404) {
        req.payload.logger.warn({ err: error }, 'Unable to disconnect a revoked voice room participant')
      }
    }
  }))
  return doc
}
