import { createLocalReq } from 'payload'
import { spacePayload } from '../src/lib/payload'
import { changeRelease, previewRelease } from '../src/lib/publication'

const email = process.env.HYPER_SPACE_ADMIN_EMAIL
const password = process.env.HYPER_SPACE_ADMIN_PASSWORD
if (!email || !password || password.length < 12) {
  throw new Error('请在环境中设置管理员邮箱和至少 12 位的 HYPER_SPACE_ADMIN_PASSWORD。')
}
const payload = await spacePayload()
try {
  const existing = (await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1 })).docs[0]
  const admin = existing ?? await payload.create({
    collection: 'users', overrideAccess: true,
    data: { email, password, name: '本地管理员', role: 'platform-admin' },
  })
  if (admin.role !== 'platform-admin') throw new Error('该邮箱已有非平台管理员账号，请指定管理员邮箱。')
  const req = await createLocalReq({ user: admin }, payload)
  const found = await payload.find({
    collection: 'locations', req, where: { slug: { equals: 'harbor-coffee' } }, limit: 1,
  })
  if (found.totalDocs) {
    console.log('示例场所已经存在。')
  } else {
    const org = await payload.create({ collection: 'organizations', req, data: { name: 'Hyper Space 示例组织' } })
    const cafe = await payload.create({
      collection: 'locations', req,
      data: {
        organization: org.id, name: '港湾咖啡', slug: 'harbor-coffee', kind: 'cafe',
        summary: '一间提供手冲咖啡和小型分享活动的社区咖啡店。', hours: '周二至周日 09:00–18:00',
      },
    })
    const office = await payload.create({
      collection: 'locations', req,
      data: { organization: org.id, name: '桥工作室', slug: 'bridge-studio', kind: 'office', summary: '展示工作室正在对外分享的项目成果。' },
    })
    const place = { organization: org.id, location: cafe.id }
    await payload.create({
      collection: 'showcase', req,
      data: { ...place, kind: 'menu', category: '手冲咖啡', title: '港湾手冲', summary: '烘焙坚果与杏桃香气。', price: 32, currency: 'CNY', includeOnDisplay: true },
    })
    await payload.create({
      collection: 'showcase', req,
      data: { ...place, kind: 'menu', category: '自制甜点', title: '柠檬磅蛋糕', price: 24, currency: 'CNY', soldOut: true, includeOnDisplay: true },
    })
    await payload.create({
      collection: 'people', req,
      data: { ...place, name: '林乔（虚构）', displayName: '林乔', jobTitle: '咖啡师', publicBio: '负责手冲和当季咖啡。', includeOnDisplay: true },
    })
    await payload.create({
      collection: 'tasks', req, data: { ...place, title: '确认周末菜单与库存', status: 'todo' },
    })
    await payload.create({
      collection: 'showcase', req,
      data: { organization: org.id, location: office.id, kind: 'project', title: '社区书架改造', summary: '完成首批三处共享书架的设计提案。', includeOnDisplay: true },
    })
    for (const location of [cafe, office]) {
      const preview = await previewRelease(req, location.id)
      await changeRelease(req, location.id, { action: 'publish', expectedRevision: preview.current, fingerprint: preview.fingerprint })
    }
    console.log('已建立并发布两个虚构示例。访客页 /space/harbor-coffee，工作台 /studio。')
  }
} finally {
  await payload.db.destroy?.()
}
