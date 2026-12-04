import Link from 'next/link'

export default function Home() {
  return <main className="shell landing">
    <h1>Hyper Space</h1>
    <p>场所的任务、人员和展示内容。</p>
    <nav className="tools"><Link className="button" href="/studio">进入场所工作台</Link><Link href="/admin">内容后台</Link></nav>
  </main>
}
