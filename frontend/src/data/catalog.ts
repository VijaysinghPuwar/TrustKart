import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { get, queryString } from '@/lib/api'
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
import { qk } from './keys'
import { liveOrSaved } from './liveOrSaved'

/** Only downloaded when the API isn't answering. */
const saved = () => import('./savedCatalog')

declare global {
  interface Window {
    /** Home data requested early by /theme-init.js; consumed by the first home query. */
    __tkHome?: Promise<Home | null>
  }
}

export function useHome() {
  return useQuery({
    queryKey: qk.home,
    queryFn: ({ signal }) =>
      liveOrSaved(
        async () => {
          const early = window.__tkHome
          window.__tkHome = undefined
          return (await early) ?? get<Home>('/catalog/home', signal)
        },
        async () => (await saved()).savedHome(),
      ),
    staleTime: 60_000,
  })
}

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<Category[]>('/catalog/categories', signal),
        async () => (await saved()).savedCategories(),
      ),
    staleTime: 5 * 60_000,
  })
}

export function useProduct(slug: string) {
  return useQuery({
    queryKey: qk.product(slug),
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<ProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`, signal),
        async () => (await saved()).savedProduct(slug),
      ),
  })
}

export function useFacets(category: string | undefined) {
  return useQuery({
    queryKey: qk.facets(category ?? ''),
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<Facets>(`/catalog/categories/${encodeURIComponent(category ?? '')}/facets`, signal),
        async () => (await saved()).savedFacets(category ?? ''),
      ),
    enabled: Boolean(category),
    staleTime: 5 * 60_000,
  })
}

/** Search with interpretation. `qs` is the URL query string, so the URL is the single source of truth. */
export function useSearch(qs: string) {
  return useQuery({
    queryKey: qk.search(qs),
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<SearchResult>(`/search${qs}`, signal),
        async () => (await saved()).savedSearch(qs),
      ),
    placeholderData: keepPreviousData,
  })
}

/** Suggestions start at two characters; an empty box shows recent and example searches without a request. */
export const SUGGEST_MIN_LENGTH = 2

export function useSuggestions(q: string) {
  return useQuery({
    queryKey: qk.suggest(q),
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<Suggestions>(`/search/suggest${queryString({ q })}`, signal),
        async () => (await saved()).savedSuggestions(q),
      ),
    enabled: q.length >= SUGGEST_MIN_LENGTH,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
}

export function useLookup(ids: number[]) {
  return useQuery({
    queryKey: qk.lookup(ids),
    queryFn: ({ signal }) =>
      get<ProductCard[]>(`/catalog/products/lookup${queryString({ ids: ids.map(String) })}`, signal),
    enabled: ids.length > 0,
  })
}

export function useCompare(slugs: string[]) {
  return useQuery({
    queryKey: qk.compare(slugs),
    queryFn: ({ signal }) =>
      liveOrSaved(
        () => get<Compare>(`/catalog/compare${queryString({ slugs })}`, signal),
        async () => (await saved()).savedCompare(slugs),
      ),
    enabled: slugs.length >= 2,
  })
}
