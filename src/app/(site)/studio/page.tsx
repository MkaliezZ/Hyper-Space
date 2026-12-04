import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createLocalReq } from 'payload'
import { ChatPanel } from '@/components/SpaceChat'
import { TaskBoard } from '@/components/TaskBoard'
import { ReleaseForm } from '@/components/ReleaseForm'
import { VenueDisplay } from '@/components/VenueDisplay'
import { canUseLocation, managers, relationId } from '@/lib/access'
import { spacePayload } from '@/lib/payload'
import { previewRelease } from '@/lib/publication'
import type { Location, User } from '@/payload-types'

export const dynamic = 'force-dynamic'

export default async function Studio({ searchParams }: { searchParams: Promise<{ location?: string }> }) {
  const payload = await spacePayload()
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  if (!user) redirect('/admin/login')
  const req = await createLocalReq({ user, req: { headers: requestHeaders } }, payload)
  const scoped = { req, overrideAccess: false as const, user }
  const { docs: locations } = await payload.find({ ...scoped, collection: 'locations', pagination: false, depth: 0, sort: 'name' })
  const requested = (await searchParams).location
  const selected = requested ? locations.find((location) => location.slug === requested) : locations[0]
  return <main className="shell studio">
    <header className="topbar"><Link href="/">Hyper Space</Link><nav className="tools"><span>{user.name}</span><Link href="/admin">内容后台</Link></nav></header>
    <section><h1>场所工作台</h1>
      <nav aria-label="切换场所" className="tools">{locations.map((location) =>
        <Link key={location.id} href={'/studio?location=' + location.slug} aria-current={selected?.id === location.id ? 'page' : undefined}>{location.name}</Link>,
      )}</nav>
    </section>
    {selected ? <SpaceStudio selected={selected} scoped={scoped} /> : <p>{requested ? '当前账号无法访问这个场所。' : '当前账号尚未分配场所。'}</p>}
  </main>
}

type Scope = { req: Awaited<ReturnType<typeof createLocalReq>>; overrideAccess: false; user: User }

async function SpaceStudio({ selected, scoped }: { selected: Location; scoped: Scope }) {
  const { req, user } = scoped
  const payload = req.payload
  const manage = await canUseLocation(req, relationId(selected.organization)!, selected.id, managers)
  const [{ docs: tasks }, preview] = await Promise.all([
    payload.find({ ...scoped, collection: 'tasks', pagination: false, depth: 1, where: { location: { equals: selected.id } }, sort: ['dueDate', 'id'] }),
    manage ? previewRelease(req, selected.id) : null,
  ])
  return <>
    <section>
      <div className="section-heading"><h2>{selected.name} · 任务看板</h2>
        {manage && <Link href="/admin/collections/tasks/create">新建任务</Link>}</div>
      <TaskBoard tasks={tasks.map((task) => ({
        id: task.id, title: task.title, status: task.status, dueDate: task.dueDate,
        assignee: typeof task.assignee === 'object' ? task.assignee?.name : undefined,
        movable: manage || relationId(task.assignee) === user.id,
      }))} />
    </section>
    <ChatPanel key={selected.id} location={selected.id} />
    {preview && <section>
      <div className="section-heading"><h2>展示发布</h2>
        <nav className="tools">
          <Link href="/admin/collections/people">维护人员</Link><Link href="/admin/collections/showcase">维护展项</Link>
          {preview.active && <><Link href={'/space/' + selected.slug}>访客页</Link><Link href={'/screen/' + selected.slug}>屏幕版</Link></>}
        </nav>
      </div>
      <p className="muted">{preview.active ? '当前公开版本 ' + preview.current : '当前没有公开版本'}</p>
      <details><summary>预览待发布内容</summary><VenueDisplay data={preview.snapshot} preview /></details>
      <ReleaseForm location={selected.id} current={preview.current} active={preview.active} previous={preview.previous} fingerprint={preview.fingerprint} />
    </section>}
  </>
}
