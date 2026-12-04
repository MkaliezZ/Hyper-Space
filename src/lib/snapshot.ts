import { createHash } from 'node:crypto'
import type { Location, Media, Person, Showcase } from '@/payload-types'
import { relationId } from './access'

type PublishedImage = { id: number; alt: string }
export type PublicPerson = { id: number; name: string; title: string; bio?: string; image?: PublishedImage }
export type PublicItem = {
  id: number; title: string; kind: Showcase['kind']; category?: string; summary?: string
  price?: number; currency?: string; soldOut?: boolean; image?: PublishedImage
}
export type Snapshot = {
  location: Pick<Location, 'slug' | 'name' | 'kind'> & { summary?: string; hours?: string; address?: string }
  people: PublicPerson[]
  items: PublicItem[]
}

export function buildSnapshot(location: Location, people: Person[], items: Showcase[], media: ReadonlyMap<number, Media>): Snapshot {
  function publishedImage(value: unknown): PublishedImage | undefined {
    const id = relationId(value)
    const image = id && media.get(id)
    return image && image.filename && relationId(image.location) === location.id
      ? { id: image.id, alt: image.alt } : undefined
  }

  return {
    location: {
      slug: location.slug, name: location.name, kind: location.kind,
      summary: location.summary || undefined, hours: location.hours || undefined, address: location.address || undefined,
    },
    people: people.filter((person) => person.includeOnDisplay && relationId(person.location) === location.id)
      .map((person) => ({
        id: person.id, name: person.displayName?.trim() || '', title: person.jobTitle,
        bio: person.publicBio || undefined, image: publishedImage(person.image),
      }))
      .filter((person) => person.name),
    items: items.filter((item) => item.includeOnDisplay && relationId(item.location) === location.id)
      .map((item) => ({
        id: item.id, title: item.title, kind: item.kind,
        category: item.category || undefined, summary: item.summary || undefined, image: publishedImage(item.image),
        ...(item.kind === 'menu' && {
          price: item.price ?? undefined, currency: item.currency ?? 'CNY', soldOut: Boolean(item.soldOut),
        }),
      })),
  }
}

// Adapted from Hyper Campus src/protocol/index.mjs canonical and digest helpers.
export function fingerprint(snapshot: Snapshot) {
  const canonical = JSON.stringify(snapshot, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value,
  )
  return createHash('sha256').update(canonical).digest('hex')
}

export function imageIds(snapshot: Snapshot) {
  return [...new Set([...snapshot.people, ...snapshot.items].flatMap((entry) => entry.image ? [entry.image.id] : []))]
}
