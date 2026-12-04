import { notFound } from 'next/navigation'
import { VenueDisplay } from '@/components/VenueDisplay'
import { spacePayload } from '@/lib/payload'
import { publicRelease } from '@/lib/publication'

export const dynamic = 'force-dynamic'

export default async function VisitorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const published = await publicRelease(await spacePayload(), slug)
  if (!published) notFound()
  return <main className="shell visitor"><VenueDisplay data={published.snapshot} /></main>
}
