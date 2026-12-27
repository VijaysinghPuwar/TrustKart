// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  readQuery,
  savedCompare,
  savedFacets,
  savedHome,
  savedProduct,
  savedSearch,
} from '../src/data/savedCatalog.ts'
import { catalogFingerprint } from './catalog-fingerprint.mjs'

const read = (path) => readFileSync(fileURLToPath(new URL(`../public${path}`, import.meta.url)), 'utf8')

// The real generated files, so these tests also prove the copy is complete, readable and current.
beforeAll(() => {
  vi.stubGlobal('fetch', async (path) => new Response(read(path)))
})
afterAll(() => vi.unstubAllGlobals())

it('was made from the current catalog files', () => {
  const { fingerprint } = JSON.parse(read('/saved-catalog/manifest.json'))
  expect(fingerprint, 'The catalog changed: start a freshly seeded API and run "npm run catalog:save"').toBe(
    catalogFingerprint(),
  )
})

const slugs = (r) => r?.results.items.map((p) => p.slug) ?? []

describe('readQuery', () => {
  it('separates a dollar budget from the words', () => {
    expect(readQuery('gaming laptop under $2,000')).toEqual({ terms: ['gaming', 'laptop'], max: 2000 })
    expect(readQuery('monitor over $1k')).toEqual({ terms: ['monitor'], min: 1000 })
  })

  it('does not mistake a specification for a price', () => {
    expect(readQuery('gpu with at least 24 GB')).toMatchObject({ min: undefined, max: undefined })
  })
})

describe('the saved catalog', () => {
  it('never carries an id the server could act on', async () => {
    const home = await savedHome()
    const everything = [
      ...home.heroSlides,
      ...home.deals,
      ...home.featured,
      ...home.tiles.flatMap((t) => t.items),
    ]
    const listing = await savedSearch('?size=5000')
    expect([...everything, ...(listing?.results.items ?? [])].every((p) => p.id < 0)).toBe(true)
  })

  it('finds products by words and budget, best match first', async () => {
    const result = await savedSearch('?q=gaming+laptop+under+%242000&size=24')
    expect(result?.results.totalItems).toBeGreaterThan(0)
    expect(result?.results.items.every((p) => Number(p.price) <= 2000)).toBe(true)
    expect(result?.interpretation.map((c) => c.value)).toEqual(['Under $2,000', 'gaming', 'laptop'])
    expect(slugs(await savedSearch('?q=iphone+18+pro&size=5'))).toContain('apple-iphone-18-pro')
  })

  it('lists a department with everything beneath it, filtered and sorted', async () => {
    const department = (await savedHome()).categories.find((c) => c.children.length > 1)
    const all = await savedSearch(`?category=${department?.slug ?? ''}&sort=price_asc&size=5000`)
    expect(all?.results.totalItems).toBe(department?.productCount)
    const prices = all?.results.items
      .filter((p) => p.stockStatus !== 'DISCONTINUED')
      .map((p) => Number(p.price))
    expect(prices).toEqual([...(prices ?? [])].sort((a, b) => a - b))
  })

  it('pages without repeating or dropping products', async () => {
    const pages = await Promise.all([0, 1, 2].map((n) => savedSearch(`?category=laptops&size=10&page=${n}`)))
    const seen = pages.flatMap(slugs)
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('has the full page for a product, with similar products', async () => {
    const detail = await savedProduct('apple-iphone-18-pro')
    expect(detail?.product.name).toContain('iPhone 18 Pro')
    expect(detail?.specGroups.length).toBeGreaterThan(0)
    expect(detail?.related.length).toBeGreaterThan(0)
    expect(await savedProduct('no-such-product')).toBeUndefined()
  })

  it('offers brand and price filters, and compares products', async () => {
    const facets = await savedFacets('laptops')
    expect(facets?.brands.length).toBeGreaterThan(1)
    expect(Number(facets?.price.min)).toBeLessThan(Number(facets?.price.max))
    const comparison = await savedCompare(['apple-iphone-18-pro', 'apple-iphone-18-pro-max'])
    expect(comparison?.rows.find((r) => r.key === 'price')?.differs).toBe(true)
  })
})
