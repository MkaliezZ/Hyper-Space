import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { RefreshScreen } from '@/components/RefreshScreen'
import { VenueDisplay } from '@/components/VenueDisplay'
import { spacePayload } from '@/lib/payload'
import { publicRelease } from '@/lib/publication'

export const dynamic = 'force-dynamic'

export default async function ScreenPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const published = await publicRelease(await spacePayload(), slug)
  if (!published) return <main className="shell landing"><RefreshScreen /><p>暂无已发布的展示内容。</p></main>
  const request = await headers()
  const protocol = request.get('x-forwarded-proto') === 'https' ? 'https' : 'http'
  const origin = process.env.HYPER_SPACE_PUBLIC_ORIGIN || protocol + '://' + request.get('host')
  const url = new URL('/space/' + encodeURIComponent(slug), origin)
  const qr = await QRCode.toDataURL(url.href, { margin: 2, width: 192 })
  return <main className="shell screen">
    <RefreshScreen />
    <VenueDisplay data={published.snapshot} />
    <footer className="screen-footer"><div><p>扫码在手机上查看</p><small>发布于 {new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(published.publishedAt))} UTC</small></div>
      <img src={qr} width={112} height={112} alt="访客页面二维码" />
    </footer>
  </main>
}
