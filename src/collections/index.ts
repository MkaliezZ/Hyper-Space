import { APIError, type CollectionConfig, type Field } from 'payload'
import { disconnectFormerMembers } from '@/lib/voice-room'
import {
  getLocation, isPlatformAdmin, locationAccess, managers, memberCanUseLocation, never, organizationAccess,
  platformOnly, protectPlacement, readableAccounts, recordsAccess, relationId, roles, signedIn, taskUpdate,
} from '@/lib/access'

export const taskStatuses = [
  { value: 'todo', label: '待办' },
  { value: 'doing', label: '进行中' },
  { value: 'done', label: '完成' },
]

const venueTypes = [
  { value: 'office', label: '办公室' },
  { value: 'cafe', label: '咖啡店' },
  { value: 'bookstore', label: '书店' },
  { value: 'retail', label: '社区店' },
  { value: 'bar', label: '酒吧' },
  { value: 'other', label: '其他' },
]

const slug: Field = {
  name: 'slug', label: '公开地址标识', type: 'text', required: true, unique: true, maxLength: 64,
  validate: (value: unknown) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
    ? true : '请使用小写字母、数字和连字符。',
}

const placement: Field[] = [
  { name: 'organization', label: '组织', type: 'relationship', relationTo: 'organizations', required: true, index: true, admin: { hidden: true } },
  { name: 'location', label: '场所', type: 'relationship', relationTo: 'locations', required: true, index: true },
]

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: '登录账号', plural: '登录账号' },
  auth: { maxLoginAttempts: 6, lockTime: 10 * 60 * 1000, tokenExpiration: 3600 },
  admin: { useAsTitle: 'name' },
  access: {
    create: platformOnly,
    read: readableAccounts,
    update: ({ req }) => isPlatformAdmin(req.user) || (req.user ? { id: { equals: req.user.id } } : false),
    delete: never,
  },
  fields: [
    { name: 'name', label: '账号名称', type: 'text', required: true, maxLength: 100 },
    {
      name: 'role', label: '平台权限', type: 'select', required: true, defaultValue: 'member',
      options: ['platform-admin', 'member'],
      access: { create: ({ req }) => isPlatformAdmin(req.user), update: ({ req }) => isPlatformAdmin(req.user) },
    },
  ],
}

export const Organizations: CollectionConfig = {
  slug: 'organizations',
  labels: { singular: '组织', plural: '组织' },
  admin: { useAsTitle: 'name' },
  access: { create: platformOnly, read: organizationAccess(), update: organizationAccess(['owner']), delete: never },
  fields: [{ name: 'name', label: '组织名称', type: 'text', required: true, maxLength: 100 }],
}

export const Locations: CollectionConfig = {
  slug: 'locations',
  labels: { singular: '场所', plural: '场所' },
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'kind', 'slug', 'organization'] },
  access: { create: signedIn, read: locationAccess(), update: locationAccess(['owner']), delete: never },
  hooks: {
    beforeValidate: [async ({ data, originalDoc, req }) => {
      if (!data) return data
      const previous = relationId(originalDoc?.organization)
      const org = relationId(data.organization ?? previous)
      if (!org || (previous && previous !== org)) throw new APIError('请选择场所的固定所属组织。', 400)
      if (originalDoc?.slug && data.slug && originalDoc.slug !== data.slug) {
        throw new APIError('已建立的公开地址标识不可更改。', 400)
      }
      const ownsOrganization = await organizationAccess(['owner'])({ req })
      if (ownsOrganization !== true) {
        if (!ownsOrganization) throw new APIError('只有组织负责人可管理场所。', 403)
        const match = await req.payload.count({
          collection: 'organizations', overrideAccess: true, req,
          where: { and: [ownsOrganization, { id: { equals: org } }] },
        })
        if (!match.totalDocs) throw new APIError('只有该组织负责人可管理场所。', 403)
      }
      return data
    }],
  },
  fields: [
    { name: 'organization', label: '所属组织', type: 'relationship', relationTo: 'organizations', required: true, index: true },
    { name: 'name', label: '场所名称', type: 'text', required: true, maxLength: 100 },
    slug,
    { name: 'kind', label: '场所类型', type: 'select', required: true, options: venueTypes },
    { name: 'summary', label: '对外简介', type: 'textarea', maxLength: 500 },
    { name: 'hours', label: '对外营业或开放时间', type: 'text', maxLength: 160 },
    { name: 'address', label: '对外地址', type: 'text', maxLength: 240 },
  ],
}

export const Memberships: CollectionConfig = {
  slug: 'memberships',
  labels: { singular: '成员授权', plural: '成员授权' },
  admin: { defaultColumns: ['user', 'organization', 'role', 'locations', 'active'] },
  access: {
    read: ({ req }) => isPlatformAdmin(req.user) || (req.user ? { user: { equals: req.user.id } } : false),
    create: platformOnly, update: platformOnly, delete: never,
  },
  indexes: [{ fields: ['organization', 'user'], unique: true }],
  hooks: {
    afterChange: [disconnectFormerMembers],
    beforeValidate: [async ({ data, originalDoc, operation, req }) => {
      if (!data) return data
      const org = relationId(data.organization ?? originalDoc?.organization)
      const account = relationId(data.user ?? originalDoc?.user)
      const selected: unknown[] = data.locations ?? originalDoc?.locations ?? []
      if (!org || !account) throw new APIError('请选择组织和登录账号。', 400)
      if (operation === 'update' && (org !== relationId(originalDoc?.organization) || account !== relationId(originalDoc?.user))) {
        throw new APIError('成员授权的组织和账号创建后固定。', 400)
      }
      if ((data.role ?? originalDoc?.role) !== 'owner' && !selected.length) {
        throw new APIError('店长和成员至少需要一个场所。', 400)
      }
      for (const location of selected) {
        const id = relationId(location)
        if (!id || relationId((await getLocation(req, id)).organization) !== org) {
          throw new APIError('成员仅可授权到本组织的场所。', 400)
        }
      }
      return data
    }],
  },
  fields: [
    { name: 'organization', label: '组织', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'user', label: '登录账号', type: 'relationship', relationTo: 'users', required: true },
    { name: 'role', label: '组织角色', type: 'select', required: true, options: [...roles] },
    { name: 'locations', label: '授权场所（组织负责人覆盖全部）', type: 'relationship', relationTo: 'locations', hasMany: true },
    { name: 'active', label: '当前有效', type: 'checkbox', required: true, defaultValue: true },
  ],
}

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  labels: { singular: '任务', plural: '任务' },
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'status', 'location', 'assignee', 'dueDate'] },
  access: { read: recordsAccess(), create: signedIn, update: taskUpdate, delete: recordsAccess(managers) },
  hooks: {
    beforeValidate: [
      protectPlacement(true),
      async ({ data, originalDoc, req }) => {
        if (!data || !('assignee' in data) || data.assignee === null) return data
        const assignee = relationId(data.assignee)
        const organization = relationId(data.organization)
        const location = relationId(data.location)
        if (assignee === relationId(originalDoc?.assignee)) return data
        if (!assignee || !organization || !location || !(await memberCanUseLocation(req, assignee, organization, location))) {
          throw new APIError('任务只能分配给该场所有效成员。', 400)
        }
        return data
      },
    ],
  },
  fields: [
    ...placement,
    { name: 'title', label: '任务', type: 'text', required: true, maxLength: 160 },
    { name: 'description', label: '内部说明', type: 'textarea', maxLength: 2000 },
    { name: 'status', label: '状态', type: 'select', required: true, defaultValue: 'todo', options: taskStatuses },
    { name: 'assignee', label: '负责人', type: 'relationship', relationTo: 'users' },
    { name: 'dueDate', label: '截止日期', type: 'date', admin: { date: { pickerAppearance: 'dayOnly' } } },
  ],
}

export const People: CollectionConfig = {
  slug: 'people',
  labels: { singular: '人员', plural: '人员列表' },
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'jobTitle', 'location', 'includeOnDisplay'] },
  access: { read: recordsAccess(), create: signedIn, update: recordsAccess(managers), delete: recordsAccess(managers) },
  hooks: { beforeValidate: [protectPlacement(), validateDisplayMedia] },
  fields: [
    ...placement,
    { name: 'name', label: '内部姓名', type: 'text', required: true, maxLength: 100 },
    { name: 'jobTitle', label: '岗位', type: 'text', required: true, maxLength: 80 },
    { name: 'email', label: '内部联系方式', type: 'email' },
    { name: 'includeOnDisplay', label: '已确认可以在访客页展示名片', type: 'checkbox', defaultValue: false },
    { name: 'displayName', label: '对外显示的名字', type: 'text', maxLength: 100 },
    { name: 'publicBio', label: '对外简介', type: 'textarea', maxLength: 500 },
    { name: 'image', label: '对外照片', type: 'upload', relationTo: 'media' },
  ],
}

export const Showcase: CollectionConfig = {
  slug: 'showcase',
  labels: { singular: '展项', plural: '展示内容' },
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'kind', 'location', 'includeOnDisplay'] },
  access: { read: recordsAccess(), create: signedIn, update: recordsAccess(managers), delete: recordsAccess(managers) },
  hooks: { beforeValidate: [protectPlacement(), validateDisplayMedia] },
  fields: [
    ...placement,
    { name: 'title', label: '标题', type: 'text', required: true, maxLength: 140 },
    {
      name: 'kind', label: '类型', type: 'select', required: true,
      options: [
        { value: 'menu', label: '菜单' }, { value: 'book', label: '书单' },
        { value: 'project', label: '项目成果' }, { value: 'announcement', label: '公告与活动' },
      ],
    },
    { name: 'category', label: '栏目', type: 'text', maxLength: 80 },
    { name: 'summary', label: '公开简介', type: 'textarea', maxLength: 1000 },
    { name: 'internalNote', label: '内部备注', type: 'textarea', maxLength: 1000 },
    { name: 'image', label: '展示图片', type: 'upload', relationTo: 'media' },
    { name: 'price', label: '价格', type: 'number', min: 0, max: 1_000_000, admin: { condition: (_, sibling) => sibling.kind === 'menu' } },
    { name: 'currency', label: '货币', type: 'select', defaultValue: 'CNY', options: ['CNY', 'USD', 'EUR', 'JPY'], admin: { condition: (_, sibling) => sibling.kind === 'menu' } },
    { name: 'soldOut', label: '售罄', type: 'checkbox', defaultValue: false, admin: { condition: (_, sibling) => sibling.kind === 'menu' } },
    { name: 'position', label: '排列顺序', type: 'number', defaultValue: 0 },
    { name: 'includeOnDisplay', label: '纳入下次对外发布', type: 'checkbox', defaultValue: false },
  ],
}

async function validateDisplayMedia({ data, req }: Parameters<ReturnType<typeof protectPlacement>>[0]) {
  const mediaId = relationId(data?.image)
  if (!mediaId) return data
  const image = await req.payload.findByID({
    collection: 'media', id: mediaId, depth: 0, overrideAccess: true, disableErrors: true, req,
  })
  if (!image || relationId(image.location) !== relationId(data?.location)) {
    throw new APIError('只能选择本场所的素材。', 400)
  }
  return data
}

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: '素材', plural: '展示素材' },
  admin: { useAsTitle: 'alt' },
  access: { read: recordsAccess(managers), create: signedIn, update: never, delete: never },
  hooks: { beforeValidate: [protectPlacement()] },
  upload: {
    staticDir: process.env.HYPER_SPACE_MEDIA_DIR ?? '.local/media',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    filesRequiredOnCreate: true,
  },
  fields: [
    ...placement,
    { name: 'alt', label: '图片描述', type: 'text', required: true, maxLength: 180 },
  ],
}

export const Releases: CollectionConfig = {
  slug: 'releases',
  labels: { singular: '发布记录', plural: '发布记录' },
  admin: { hidden: true },
  access: { read: never, create: never, update: never, delete: never },
  indexes: [{ fields: ['location', 'revision'], unique: true }],
  fields: [
    ...placement,
    { name: 'revision', type: 'number', required: true, min: 1 },
    { name: 'action', type: 'select', options: ['publish', 'withdraw', 'restore'], required: true },
    { name: 'actor', type: 'relationship', relationTo: 'users', required: true },
    { name: 'fingerprint', type: 'text' },
    { name: 'snapshot', type: 'json' },
  ],
}

export const Messages: CollectionConfig = {
  slug: 'messages',
  labels: { singular: '员工消息', plural: '员工消息' },
  admin: { hidden: true },
  access: { read: recordsAccess(), create: never, update: never, delete: never },
  indexes: [{ fields: ['location', 'sender', 'requestId'], unique: true }],
  upload: {
    staticDir: process.env.HYPER_SPACE_VOICE_DIR ?? '.local/voice',
    // Container detection can report WebM/MP4 recordings as video even when only audio
    // was captured. The message endpoint separately validates the declared audio format.
    mimeTypes: ['audio/webm', 'video/webm', 'audio/ogg', 'audio/opus', 'audio/mp4', 'audio/x-m4a', 'video/mp4'],
    filesRequiredOnCreate: false,
  },
  fields: [
    ...placement,
    { name: 'sender', type: 'relationship', relationTo: 'users', required: true },
    { name: 'senderName', type: 'text', required: true },
    { name: 'requestId', type: 'text', required: true, maxLength: 36 },
    { name: 'requestHash', type: 'text', required: true, hidden: true },
    { name: 'kind', type: 'select', options: ['text', 'voice'], required: true },
    { name: 'text', type: 'textarea', maxLength: 2000 },
  ],
}
