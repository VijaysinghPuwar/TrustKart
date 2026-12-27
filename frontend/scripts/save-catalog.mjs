// Saves the public catalog as static files, which the site falls back to while the API is asleep or down
// (src/data/savedCatalog.ts reads them). Run it against a freshly seeded local API whenever the catalog changes:
//
//   npm run catalog:save            (API on http://localhost:8080)
//
// The files are the API's own responses with two changes: product ids become negative, because ids belong to one
// database and a saved page must never act on a product in another; and live stock counts are dropped.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { catalogFingerprint } from './catalog-fingerprint.mjs'

const api = `${process.argv[2] ?? 'http://localhost:8080'}/api/v1/catalog`
const out = fileURLToPath(new URL('../public/saved-catalog/', import.meta.url))
const PAGE_SIZE = 48
const PARALLEL = 16

async function get(path) {
  const res = await fetch(api + path)
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res.json()
}

async function inBatches(items, work) {
  const results = []
  for (let i = 0; i < items.length; i += PARALLEL)
    results.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(work))))
  return results
}

const first = await get(`/products?size=${PAGE_SIZE}&page=0`)
const pages = await inBatches([...Array(first.totalPages).keys()], (page) => get(`/products?size=${PAGE_SIZE}&page=${page}`))
const live = pages.flatMap((p) => p.items).sort((a, b) => a.id - b.id)
if (live.length !== first.totalItems || new Set(live.map((p) => p.id)).size !== live.length)
  throw new Error(`Expected ${first.totalItems} distinct products, got ${live.length}`)

const savedId = new Map(live.map((p, i) => [p.id, -(i + 1)]))
const save = ({ stockLeft: _, ...card }) => ({
  ...card,
  id: savedId.get(card.id),
  stockStatus: card.stockStatus === 'LOW_STOCK' ? 'IN_STOCK' : card.stockStatus,
  maxQuantity: card.maxQuantity > 0 ? 10 : 0,
})

const details = await inBatches(live, (p) => get(`/products/${p.slug}`))
const products = live.map((card, i) => ({ ...save(card), collections: details[i].collections }))

const byCategory = {}
for (const { product, collections: _, related, ...detail } of details) {
  byCategory[product.category.slug] ??= {}
  byCategory[product.category.slug][product.slug] = { ...detail, related: related.map((r) => savedId.get(r.id)) }
}

const home = await get('/home')
const savedHome = {
  ...home,
  hero: home.hero && save(home.hero),
  heroSlides: home.heroSlides.map(save),
  tiles: home.tiles.map((t) => ({ ...t, items: t.items.map(save) })),
  deals: home.deals.map(save),
  featured: home.featured.map(save),
}

rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}details`, { recursive: true })
let bytes = 0
const write = (file, data) => {
  const json = JSON.stringify(data)
  bytes += json.length
  writeFileSync(out + file, `${json}\n`)
}
write('home.json', savedHome)
write('products.json', products)
for (const [category, entries] of Object.entries(byCategory)) write(`details/${category}.json`, entries)
write('manifest.json', { products: products.length, fingerprint: catalogFingerprint() })
console.log(`Saved ${products.length} products in ${Object.keys(byCategory).length} categories (${(bytes / 1e6).toFixed(1)} MB)`)
