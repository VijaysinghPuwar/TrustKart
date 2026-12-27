import type {
  Category,
  Compare,
  Facets,
  Home,
  ProductCard,
  ProductDetail,
  SearchResult,
  Suggestions,
} from '@/lib/types'

/**
 * Answers catalog reads from the files `npm run catalog:save` put in public/saved-catalog, for when the API is
 * asleep or down (see liveOrSaved.ts). Search here is deliberately simpler than the server's: words, a "$" budget
 * and the listing filters, but no category phrases or specification filters.
 */
type SavedProduct = ProductCard & { collections: string[] }
type SavedDetail = Omit<ProductDetail, 'product' | 'collections' | 'related'> & { related: number[] }

const files = new Map<string, Promise<unknown>>()
function file<T>(path: string): Promise<T> {
  let loading = files.get(path)
  if (!loading) {
    loading = fetch(`/saved-catalog/${path}`).then((res) => {
      if (!res.ok) throw new Error(`Saved catalog file ${path}: HTTP ${res.status}`)
      return res.json() as Promise<unknown>
    })
    loading.catch(() => files.delete(path)) // a failed download can be tried again
    files.set(path, loading)
  }
  return loading as Promise<T>
}

const allProducts = () => file<SavedProduct[]>('products.json')
export const savedHome = () => file<Home>('home.json')
export const savedCategories = async (): Promise<Category[]> => (await savedHome()).categories

export async function savedProduct(slug: string): Promise<ProductDetail | undefined> {
  const products = await allProducts()
  const product = products.find((p) => p.slug === slug)
  if (!product) return undefined
  const { related, ...detail } = (
    await file<Record<string, SavedDetail>>(`details/${product.category.slug}.json`)
  )[slug] as SavedDetail
  const byId = new Map(products.map((p) => [p.id, p]))
  return {
    ...detail,
    product,
    collections: product.collections,
    related: related.flatMap((id) => byId.get(id) ?? []),
  }
}

function findCategory(tree: Category[], slug: string): Category | undefined {
  for (const node of tree) {
    const found = node.slug === slug ? node : findCategory(node.children, slug)
    if (found) return found
  }
  return undefined
}

const slugsUnder = (node: Category): string[] => [node.slug, ...node.children.flatMap(slugsUnder)]

async function inCategory(slug: string) {
  const node = findCategory(await savedCategories(), slug)
  if (!node) return undefined
  const slugs = new Set(slugsUnder(node))
  return { node, products: (await allProducts()).filter((p) => slugs.has(p.category.slug)) }
}

export async function savedFacets(category: string): Promise<Facets | undefined> {
  const found = await inCategory(category)
  if (!found || found.products.length === 0) return undefined
  const brands = new Map<string, { value: string; label: string; count: number }>()
  for (const { brand } of found.products) {
    const entry = brands.get(brand.slug) ?? { value: brand.slug, label: brand.name, count: 0 }
    entry.count++
    brands.set(brand.slug, entry)
  }
  const byPrice = [...found.products].sort((a, b) => Number(a.price) - Number(b.price))
  return {
    category: { slug: found.node.slug, name: found.node.name },
    brands: [...brands.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    price: { min: byPrice[0]?.price ?? '0.00', max: byPrice.at(-1)?.price ?? '0.00' },
    specs: [],
  }
}

// ---- Search ----------------------------------------------------------------------------------------------

const STOPWORDS = new Set(
  'a an and at best buy cheap for from in me my need of on or some the to want with'.split(' '),
)
const MAX_BUDGET = /\b(?:under|below|less than|up to|at most|max)\s*\$\s*([\d,]+(?:\.\d+)?)\s*(k\b)?/
const MIN_BUDGET = /\b(?:over|above|more than|at least|min)\s*\$\s*([\d,]+(?:\.\d+)?)\s*(k\b)?/

export interface SavedQuery {
  terms: string[]
  min?: number
  max?: number
}

/** "gaming laptop under $2,000" becomes { terms: ['gaming', 'laptop'], max: 2000 }. */
export function readQuery(raw: string): SavedQuery {
  let text = raw.toLowerCase()
  const budget = (pattern: RegExp) => {
    const match = pattern.exec(text)
    if (!match) return undefined
    text = text.replace(match[0], ' ')
    return Number(match[1]?.replaceAll(',', '')) * (match[2] ? 1000 : 1)
  }
  const max = budget(MAX_BUDGET)
  const min = budget(MIN_BUDGET)
  const words = text.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOPWORDS.has(w))
  return { terms: [...new Set(words)].slice(0, 8), min, max }
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/)
const hits = (term: string, text: string) => {
  const stem = term.length > 3 && term.endsWith('s') ? term.slice(0, -1) : term
  return words(text).some((w) => w.startsWith(stem))
}

/** 0 when the word doesn't appear; higher the more prominently it does. */
function score(p: SavedProduct, term: string): number {
  if (hits(term, p.name)) return 4
  if (hits(term, p.category.name)) return 3
  if (hits(term, p.brand.name)) return 2
  return hits(term, p.summary) ? 1 : 0
}

function matches(products: SavedProduct[], terms: string[], any: boolean): Map<SavedProduct, number> {
  const found = new Map<SavedProduct, number>()
  for (const p of products) {
    const scores = terms.map((t) => score(p, t))
    if (any ? scores.some(Boolean) : scores.every(Boolean))
      found.set(
        p,
        scores.reduce((a, b) => a + b, 0),
      )
  }
  return found
}

const price = (p: ProductCard) => Number(p.price)
const saving = (p: ProductCard) => (p.compareAtPrice ? 1 - price(p) / Number(p.compareAtPrice) : -1)
const featuredFirst = (a: ProductCard, b: ProductCard) =>
  Number(b.featured) - Number(a.featured) || price(b) - price(a)

const SORTS: Record<string, (a: ProductCard, b: ProductCard) => number> = {
  featured: featuredFirst,
  price_asc: (a, b) => price(a) - price(b),
  price_desc: (a, b) => price(b) - price(a),
  discount: (a, b) => saving(b) - saving(a),
  name: (a, b) => a.name.localeCompare(b.name),
}

const money = (n: number) => `$${n.toLocaleString('en-US')}`

/** Mirrors GET /search for the same query string. Undefined when it names a category the copy doesn't have. */
export async function savedSearch(qs: string): Promise<SearchResult | undefined> {
  const params = new URLSearchParams(qs)
  const q = params.get('q')?.trim() ?? ''
  const ignored = new Set(params.getAll('ignore'))
  const read = readQuery(q)
  const terms = read.terms.filter((t) => !ignored.has(`term:${t}`))
  const useBudget = !ignored.has('budget') && !params.has('minPrice') && !params.has('maxPrice')
  const min = params.has('minPrice') ? Number(params.get('minPrice')) : useBudget ? read.min : undefined
  const max = params.has('maxPrice') ? Number(params.get('maxPrice')) : useBudget ? read.max : undefined

  const category = params.get('category')
  let products = category ? (await inCategory(category))?.products : await allProducts()
  if (!products) return undefined
  const brands = params.getAll('brand')
  const collection = params.get('collection')
  products = products.filter(
    (p) =>
      (brands.length === 0 || brands.includes(p.brand.slug)) &&
      (min === undefined || price(p) >= min) &&
      (max === undefined || price(p) <= max) &&
      (params.get('inStock') !== 'true' || p.maxQuantity > 0) &&
      (params.get('onSale') !== 'true' || p.compareAtPrice !== undefined) &&
      (!collection || p.collections.includes(collection)),
  )

  let relevance = new Map<SavedProduct, number>()
  let relaxed = false
  if (terms.length > 0) {
    relevance = matches(products, terms, false)
    if (relevance.size === 0 && terms.length > 1) {
      relevance = matches(products, terms, true)
      relaxed = relevance.size > 0
    }
    products = [...relevance.keys()]
  }
  const byRelevance = (a: SavedProduct, b: SavedProduct) =>
    (relevance.get(b) ?? 0) - (relevance.get(a) ?? 0) || featuredFirst(a, b)
  const sort = SORTS[params.get('sort') ?? ''] ?? (terms.length > 0 ? byRelevance : featuredFirst)
  const last = (p: ProductCard) => Number(p.stockStatus === 'DISCONTINUED')
  const sorted = [...products].sort((a, b) => last(a) - last(b) || sort(a, b) || b.id - a.id)

  const size = Number(params.get('size') ?? 24)
  const page = Number(params.get('page') ?? 0)
  const budget =
    useBudget && (min !== undefined || max !== undefined)
      ? min !== undefined && max !== undefined
        ? `${money(min)} to ${money(max)}`
        : max !== undefined
          ? `Under ${money(max)}`
          : `Over ${money(min ?? 0)}`
      : undefined
  return {
    query: q,
    mode: 'exact',
    smartAvailable: false,
    relaxed,
    interpretation: [
      ...(budget ? [{ kind: 'BUDGET' as const, label: 'Budget', value: budget, ignoreKey: 'budget' }] : []),
      ...terms.map((t) => ({ kind: 'TERM' as const, label: 'Keyword', value: t, ignoreKey: `term:${t}` })),
    ],
    results: {
      items: sorted.slice(page * size, (page + 1) * size),
      page,
      size,
      totalItems: sorted.length,
      totalPages: Math.ceil(sorted.length / size),
    },
  }
}

export async function savedSuggestions(q: string): Promise<Suggestions> {
  const found = await savedSearch(`?size=4&q=${encodeURIComponent(q)}`)
  return { queries: [], categories: [], interpretation: [], products: found?.results.items ?? [] }
}

// ---- Compare ---------------------------------------------------------------------------------------------

const STOCK_LABEL: Partial<Record<ProductCard['stockStatus'], string>> = {
  IN_STOCK: 'In stock',
  BACKORDER: 'Backorder',
  DISCONTINUED: 'Discontinued',
}

export async function savedCompare(slugs: string[]): Promise<Compare | undefined> {
  const details = await Promise.all(slugs.map(savedProduct))
  const found = details.filter((d) => d !== undefined)
  if (found.length < slugs.length) return undefined
  const row = (key: string, label: string, group: string, values: (string | null)[]) => ({
    key,
    label,
    group,
    values,
    differs: new Set(values).size > 1,
  })
  const specs = new Map<string, { label: string; group: string }>()
  for (const d of found)
    for (const { group, specs: list } of d.specGroups)
      for (const s of list) if (!specs.has(s.key)) specs.set(s.key, { label: s.label, group })
  return {
    products: found.map((d) => d.product),
    rows: [
      row(
        'price',
        'Price',
        'Overview',
        found.map((d) => `$${d.product.price}`),
      ),
      row(
        'availability',
        'Availability',
        'Overview',
        found.map((d) => STOCK_LABEL[d.product.stockStatus] ?? 'Out of stock'),
      ),
      row(
        'brand',
        'Brand',
        'Overview',
        found.map((d) => d.product.brand.name),
      ),
      row(
        'category',
        'Category',
        'Overview',
        found.map((d) => d.product.category.name),
      ),
      row(
        'warranty',
        'Warranty',
        'Overview',
        found.map((d) => (d.warrantyMonths ? `${d.warrantyMonths} months` : 'None')),
      ),
      ...[...specs].map(([key, { label, group }]) =>
        row(
          key,
          label,
          group,
          found.map((d) => d.specGroups.flatMap((g) => g.specs).find((s) => s.key === key)?.value ?? null),
        ),
      ),
    ],
  }
}
