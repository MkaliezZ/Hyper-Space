import { APIError, type Access, type CollectionBeforeValidateHook, type PayloadRequest, type Where } from 'payload'

export const roles = ['owner', 'manager', 'staff'] as const
export const managers = ['owner', 'manager'] as const
type Role = typeof roles[number]
type RequestUser = PayloadRequest['user']

export const isPlatformAdmin = (user: RequestUser) => user?.role === 'platform-admin'
export const platformOnly: Access = ({ req }) => isPlatformAdmin(req.user)
export const signedIn: Access = ({ req }) => Boolean(req.user)
export const never: Access = () => false

export function relationId(value: unknown): number | undefined {
  if (value && typeof value === 'object' && 'id' in value) return relationId(value.id)
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) return relationId(Number(value))
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

async function activeMemberships(req: PayloadRequest, allowed: readonly Role[], userId = req.user?.id) {
  if (!userId) return []
  const { docs } = await req.payload.find({
    collection: 'memberships',
    req,
    overrideAccess: true,
    depth: 0,
    pagination: false,
    where: { user: { equals: userId }, active: { equals: true }, role: { in: [...allowed] } },
  })
  return docs
}

// Adapted from Hyper Campus src/platform/permissions.mjs. A location grants no authority
// unless the current account has a matching organization membership.
export async function canUseLocation(
  req: PayloadRequest,
  organizationId: number,
  locationId: number,
  allowed: readonly Role[] = roles,
): Promise<boolean> {
  if (isPlatformAdmin(req.user)) return true
  return memberCanUseLocation(req, req.user?.id, organizationId, locationId, allowed)
}

export async function memberCanUseLocation(
  req: PayloadRequest,
  userId: number | undefined,
  organizationId: number,
  locationId: number,
  allowed: readonly Role[] = roles,
): Promise<boolean> {
  const memberships = await activeMemberships(req, allowed, userId)
  return memberships.some((membership) =>
    relationId(membership.organization) === organizationId &&
    (membership.role === 'owner' || membership.locations?.some((location) => relationId(location) === locationId)),
  )
}

const oneOrMore = (clauses: Where[]): Where | false => clauses.length ? { or: clauses } : false

export const organizationAccess = (allowed: readonly Role[] = roles): Access => async ({ req }) => {
  if (isPlatformAdmin(req.user)) return true
  const memberships = await activeMemberships(req, allowed)
  return memberships.length > 0
    ? { id: { in: memberships.map((membership) => relationId(membership.organization)) } }
    : false
}

export const locationAccess = (allowed: readonly Role[] = roles): Access => async ({ req }) => {
  if (isPlatformAdmin(req.user)) return true
  const memberships = await activeMemberships(req, allowed)
  return oneOrMore(memberships.map((membership) => ({
    organization: { equals: relationId(membership.organization) },
    ...(membership.role === 'owner' ? {} : { id: { in: membership.locations?.map(relationId) ?? [] } }),
  })))
}

export async function recordsAtLocations(req: PayloadRequest, allowed: readonly Role[] = roles) {
  if (isPlatformAdmin(req.user)) return true
  const memberships = await activeMemberships(req, allowed)
  return oneOrMore(memberships.map((membership) => ({
    organization: { equals: relationId(membership.organization) },
    ...(membership.role === 'owner' ? {} : { location: { in: membership.locations?.map(relationId) ?? [] } }),
  })))
}

export const recordsAccess = (allowed: readonly Role[] = roles): Access =>
  ({ req }) => recordsAtLocations(req, allowed)

export async function getLocation(req: PayloadRequest, locationId: number) {
  const location = await req.payload.findByID({
    collection: 'locations',
    id: locationId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })
  if (!location) throw new APIError('场所不存在。', 404)
  return location
}

export function protectPlacement(allowAssignedStatus = false): CollectionBeforeValidateHook {
  return async ({ req, data, originalDoc }) => {
    if (!data) return data
    const previousLocation = relationId(originalDoc?.location)
    const locationId = relationId(data.location ?? previousLocation)
    if (!locationId) throw new APIError('请选择场所。', 400)
    if (previousLocation && previousLocation !== locationId) {
      throw new APIError('记录的所属场所创建后固定。', 400)
    }
    const location = await getLocation(req, locationId)
    const organizationId = relationId(location.organization)!
    if (!(await canUseLocation(req, organizationId, locationId, managers))) {
      const canMoveTask = allowAssignedStatus && req.user && originalDoc &&
        relationId(originalDoc.assignee) === req.user.id &&
        await canUseLocation(req, organizationId, locationId)
      if (!canMoveTask) throw new APIError('你没有管理该场所记录的权限。', 403)
      for (const field of ['title', 'description', 'dueDate'] as const) {
        if (field in data && (data[field] ?? null) !== (originalDoc[field] ?? null)) {
          throw new APIError('成员仅可更新分配给自己的任务状态。', 403)
        }
      }
      if ('assignee' in data && relationId(data.assignee) !== relationId(originalDoc.assignee)) {
        throw new APIError('只有负责人可更改任务指派。', 403)
      }
    }
    if (data.organization != null && relationId(data.organization) !== organizationId) {
      throw new APIError('记录的所属组织必须与场所一致。', 400)
    }
    return { ...data, organization: organizationId, location: locationId }
  }
}

export const taskUpdate: Access = async ({ req }) => {
  const management = await recordsAtLocations(req, managers)
  if (management === true) return true
  const staffScope = await recordsAtLocations(req, ['staff'])
  if (!staffScope || !req.user) return management
  const assigned: Where = { and: [staffScope === true ? {} : staffScope, { assignee: { equals: req.user.id } }] }
  return management ? { or: [management, assigned] } : assigned
}


export const readableAccounts: Access = async ({ req }) => {
  if (isPlatformAdmin(req.user)) return true
  if (!req.user) return false
  const grants = await activeMemberships(req, managers)
  if (!grants.length) return { id: { equals: req.user.id } }
  const { docs } = await req.payload.find({
    collection: 'memberships', req, overrideAccess: true, depth: 0, pagination: false,
    where: { active: { equals: true }, organization: { in: grants.map((grant) => relationId(grant.organization)) } },
  })
  const accounts = docs.filter((member) => grants.some((grant) =>
    relationId(grant.organization) === relationId(member.organization) &&
    (grant.role === 'owner' || member.role === 'owner' ||
      member.locations?.some((location) => grant.locations?.some((target) => relationId(location) === relationId(target)))),
  ))
  return { id: { in: [req.user.id, ...accounts.map((member) => relationId(member.user))] } }
}
