import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Location, Media, Person, Showcase } from '@/payload-types'
import { buildSnapshot, fingerprint, imageIds } from '@/lib/snapshot'

test('a release contains only opted-in display entries and media belonging to the venue', () => {
  const location = { id: 3, slug: 'test-cafe', name: '咖啡店', kind: 'cafe', organization: 1 } as Location
  const people = [
    { id: 1, location: 3, name: '内部姓名', displayName: '叶', email: 'internal@example.test', jobTitle: '咖啡师', includeOnDisplay: true, image: 1 },
    { id: 2, location: 3, name: '仅内部', displayName: '内部成员', jobTitle: '店长', includeOnDisplay: false },
    { id: 3, location: 3, name: '无公开名', jobTitle: '店长', includeOnDisplay: true },
  ] as Person[]
  const items = [
    { id: 1, location: 3, title: '拿铁', kind: 'menu', price: 25, includeOnDisplay: true, image: 2, internalNote: '采购价' },
    { id: 2, location: 7, title: '别店条目', kind: 'menu', includeOnDisplay: true },
    { id: 3, location: 3, title: '未公开新品', kind: 'menu', includeOnDisplay: false },
  ] as Showcase[]
  const media = new Map<number, Media>([
    [1, { id: 1, location: 3, filename: 'public.webp', alt: '人员照片' } as Media],
    [2, { id: 2, location: 7, filename: 'private.webp', alt: '别店图片' } as Media],
  ])
  const snapshot = buildSnapshot(location, people, items, media)
  assert.deepEqual(snapshot.people.map((person) => person.name), ['叶'])
  assert.deepEqual(snapshot.items.map((item) => item.title), ['拿铁'])
  assert.deepEqual(imageIds(snapshot), [1])
  assert.doesNotMatch(JSON.stringify(snapshot), /example\.test|内部|采购价|private\.webp/)
})

test('publication fingerprints are stable across object order and change with displayed content', () => {
  const location = { id: 3, slug: 'test-cafe', name: '咖啡店', kind: 'cafe' } as Location
  const snapshot = buildSnapshot(location, [], [], new Map())
  assert.equal(fingerprint(snapshot), fingerprint({ items: [], people: [], location: snapshot.location }))
  assert.notEqual(fingerprint(snapshot), fingerprint({ ...snapshot, location: { ...snapshot.location, name: '另一名称' } }))
})
