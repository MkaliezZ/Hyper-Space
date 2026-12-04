import { APIError, createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { canUseLocation, getLocation, managers, relationId } from './access'
import { buildSnapshot, fingerprint, imageIds, type Snapshot } from './snapshot'
import type { Release } from '@/payload-types'

function takenRevision(error: unknown): boolean {
  for (let cause: unknown = error; cause && typeof cause === 'object'; cause = 'cause' in cause ? cause.cause : undefined) {
    if ('code' in cause && cause.code === '23505') return true
    if ('status' in cause && cause.status === 400 && 'data' in cause &&
        JSON.stringify(cause.data).includes('unique')) return true
  }
  return false
}

function asSnapshot(release?: Release | null): Snapshot | null {
  return release?.snapshot ? release.snapshot as unknown as Snapshot : null
}

export async function actorRequest(payload: Payload, headers: Headers) {
  const { user } = await payload.auth({ headers })
  if (!user) throw new APIError('请先登录。', 401)
  return createLocalReq({ user, req: { headers } }, payload)
}

export async function latestRelease(payload: Payload, locationId: number, req?: PayloadRequest) {
  const result = await payload.find({
    collection: 'releases', overrideAccess: true, req, depth: 0, limit: 1, sort: '-revision',
    where: { location: { equals: locationId } },
  })
  return result.docs[0] ?? null
}

async function draftsAt(req: PayloadRequest, locationId: number) {
  const common = {
    req, user: req.user, overrideAccess: false as const, depth: 0, pagination: false as const,
    where: { location: { equals: locationId }, includeOnDisplay: { equals: true } },
  }
  const [people, items] = await Promise.all([
    req.payload.find({ ...common, collection: 'people', sort: ['name', 'id'] }),
    req.payload.find({ ...common, collection: 'showcase', sort: ['position', 'id'] }),
  ])
  const ids = [...new Set([...people.docs, ...items.docs].map((entry) => relationId(entry.image)).filter((id) => id !== undefined))]
  const media = ids.length ? (await req.payload.find({
    collection: 'media', req, user: req.user, overrideAccess: false, depth: 0, pagination: false,
    where: { id: { in: ids }, location: { equals: locationId } },
  })).docs : []
  return { people: people.docs, items: items.docs, media: new Map(media.map((entry) => [entry.id, entry])) }
}

async function manageableLocation(req: PayloadRequest, locationId: number) {
  if (!req.user) throw new APIError('请先登录。', 401)
  const location = await getLocation(req, locationId)
  const organization = relationId(location.organization)!
  if (!(await canUseLocation(req, organization, locationId, managers))) {
    throw new APIError('只有该场所的负责人或店长可以发布。', 403)
  }
  return location
}

export async function previewRelease(req: PayloadRequest, locationId: number) {
  const location = await manageableLocation(req, locationId)
  const [current, drafts] = await Promise.all([latestRelease(req.payload, locationId, req), draftsAt(req, locationId)])
  const snapshot = buildSnapshot(location, drafts.people, drafts.items, drafts.media)
  const previous = current && (await req.payload.find({
    collection: 'releases', overrideAccess: true, req, depth: 0, limit: 1, sort: '-revision',
    where: { location: { equals: locationId }, revision: { less_than: current.revision }, action: { not_equals: 'withdraw' } },
  })).docs[0]
  return {
    current: current?.revision ?? 0,
    active: Boolean(current?.snapshot),
    previous: previous?.revision ?? null,
    fingerprint: fingerprint(snapshot),
    snapshot,
  }
}

export type ReleaseCommand =
  | { action: 'publish'; expectedRevision: number; fingerprint: string }
  | { action: 'withdraw'; expectedRevision: number }
  | { action: 'restore'; expectedRevision: number; targetRevision: number }

export async function changeRelease(req: PayloadRequest, locationId: number, command: ReleaseCommand) {
  const location = await manageableLocation(req, locationId)
  const current = await latestRelease(req.payload, locationId, req)
  const revision = current?.revision ?? 0
  if (revision !== command.expectedRevision) throw new APIError('已有更新，请重新预览。', 409)

  let snapshot: Snapshot | null = null
  if (command.action === 'publish') {
    const drafts = await draftsAt(req, locationId)
    snapshot = buildSnapshot(location, drafts.people, drafts.items, drafts.media)
    if (fingerprint(snapshot) !== command.fingerprint) throw new APIError('草稿已更新，请重新预览。', 409)
  }
  if (command.action === 'withdraw' && !current?.snapshot) throw new APIError('当前没有已发布的内容。', 409)
  if (command.action === 'restore') {
    const { docs } = await req.payload.find({
      collection: 'releases', overrideAccess: true, req, depth: 0, limit: 1,
      where: { location: { equals: locationId }, revision: { equals: command.targetRevision } },
    })
    snapshot = asSnapshot(docs[0])
    if (!snapshot || command.targetRevision >= revision) throw new APIError('请选择更早的已发布版本。', 400)
  }

  // Append the next revision. The compound unique index rejects a concurrent writer
  // even if it read the same head before the first writer committed.
  try {
    const release = await req.payload.create({
      collection: 'releases', req, overrideAccess: true, depth: 0,
      data: {
        organization: relationId(location.organization)!, location: locationId, revision: revision + 1,
        action: command.action, actor: req.user!.id,
        snapshot: snapshot as Release['snapshot'], fingerprint: snapshot ? fingerprint(snapshot) : null,
      },
    })
    return { revision: release.revision, active: Boolean(snapshot) }
  } catch (error) {
    if (takenRevision(error)) throw new APIError('已有更新，请重新预览。', 409)
    throw error
  }
}

export async function publicRelease(payload: Payload, slug: string) {
  const { docs } = await payload.find({
    collection: 'locations', overrideAccess: true, depth: 0, limit: 1, where: { slug: { equals: slug } },
  })
  const location = docs[0]
  if (!location) return null
  const release = await latestRelease(payload, location.id)
  const snapshot = asSnapshot(release)
  if (!snapshot || !release) return null
  return { snapshot, revision: release.revision, publishedAt: release.createdAt, locationId: location.id }
}

export async function visibleMedia(payload: Payload, slug: string, id: number) {
  const release = await publicRelease(payload, slug)
  if (!release || !imageIds(release.snapshot).includes(id)) return null
  const media = await payload.findByID({ collection: 'media', id, depth: 0, overrideAccess: true, disableErrors: true })
  return media && relationId(media.location) === release.locationId ? media : null
}
