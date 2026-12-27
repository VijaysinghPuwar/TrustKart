import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { ApiError } from '@/lib/api'

/**
 * The API runs on a free instance that sleeps when idle and takes minutes to wake. Catalog reads that it doesn't
 * answer promptly are answered from the saved copy instead, and the live store takes over as soon as it responds.
 */
export const PATIENCE_MS = 2_000
/** Once the server is known to be up, a slow answer means it is busy, so wait for it rather than go back and forth. */
export const PATIENCE_WHEN_UP_MS = 15_000
const KNOWN_UP_FOR_MS = 5 * 60_000
const FIRST_CHECK_MS = 3_000
const SLOWEST_CHECK_MS = 30_000
const CHECK_TIMEOUT_MS = 60_000 // the host holds a request open while the instance starts

/** Ids belong to one database, so saved products have negative ones: they can't be bought or put on a list. */
export const isSavedCopy = (product: { id: number }) => product.id < 0
export const SAVED_COPY_MESSAGE = 'The store server is still starting. Try again in a moment.'

let away = false
let returnedAt = -Infinity
const listeners = new Set<() => void>()

function setAway(next: boolean) {
  if (away === next) return
  away = next
  if (!away) returnedAt = Date.now()
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True while catalog pages are showing the saved copy. */
export const useServerAway = () => useSyncExternalStore(subscribe, () => away)

const knownUp = () => Date.now() - returnedAt < KNOWN_UP_FOR_MS

/** A 500 from a server that has just answered other requests is a fault in that one request, not an outage. */
const isOutage = (e: unknown) =>
  e instanceof ApiError && (e.status === 0 || e.status > 500 || (e.status === 500 && !knownUp()))

/** The live answer if it comes in time; otherwise whichever of the live and saved answers is here first. */
export async function liveOrSaved<T>(
  live: () => Promise<T>,
  saved: () => Promise<T | undefined>,
): Promise<T> {
  const savedOrNothing = () => saved().catch(() => undefined)
  if (away) return (await savedOrNothing()) ?? live()

  const attempt = live()
  const liveAnswer = attempt.then((data) => ({ data, isLive: true }))
  let patience: ReturnType<typeof setTimeout> | undefined
  const savedAnswer = new Promise<void>((resolve) => {
    patience = setTimeout(resolve, knownUp() ? PATIENCE_WHEN_UP_MS : PATIENCE_MS)
  }).then(async () => {
    const data = await savedOrNothing()
    return data === undefined ? liveAnswer : { data, isLive: false }
  })

  try {
    const answer = await Promise.race([liveAnswer, savedAnswer])
    if (!answer.isLive) {
      setAway(true)
      // Merely slow: go live as soon as this request comes back. If it fails, useServerReturn keeps checking.
      attempt.then(
        () => setAway(false),
        () => undefined,
      )
    }
    return answer.data
  } catch (e) {
    const copy = isOutage(e) ? await savedOrNothing() : undefined
    if (copy === undefined) throw e
    setAway(true)
    return copy
  } finally {
    clearTimeout(patience)
  }
}

/** Asks for one product, bypassing every cache: a cached answer would say nothing about the server. */
async function serverAnswers(): Promise<boolean> {
  try {
    const res = await fetch(`/api/v1/catalog/products?size=1&check=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    return res.ok
  } catch {
    return false
  }
}

/** While the server is away, keeps checking for it; when it returns, everything on screen reloads live. */
export function useServerReturn() {
  const client = useQueryClient()
  const isAway = useServerAway()
  useEffect(() => {
    if (!isAway) return
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const check = async (wait: number) => {
      const answered = document.visibilityState === 'visible' && (await serverAnswers())
      if (stopped) return
      if (answered) setAway(false)
      else timer = setTimeout(() => void check(Math.min(wait * 1.5, SLOWEST_CHECK_MS)), wait)
    }
    timer = setTimeout(() => void check(FIRST_CHECK_MS), FIRST_CHECK_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
      void client.invalidateQueries()
    }
  }, [isAway, client])
}
