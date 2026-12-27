const never = () => new Promise<string>(() => undefined)
const saved = () => Promise.resolve('saved')

/** The module remembers whether the server is away, so each test gets a fresh one (and its matching ApiError). */
async function load() {
  vi.resetModules()
  return { ...(await import('./liveOrSaved')), ApiError: (await import('@/lib/api')).ApiError }
}

describe('liveOrSaved', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('uses the live answer when the server is up, without touching the saved copy', async () => {
    const { liveOrSaved } = await load()
    const copy = vi.fn(saved)
    await expect(liveOrSaved(() => Promise.resolve('live'), copy)).resolves.toBe('live')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(copy).not.toHaveBeenCalled()
  })

  it('shows the saved copy when the server does not answer in time', async () => {
    const { liveOrSaved, PATIENCE_MS } = await load()
    const answer = liveOrSaved(never, saved)
    await vi.advanceTimersByTimeAsync(PATIENCE_MS)
    await expect(answer).resolves.toBe('saved')
  })

  it('shows the saved copy at once after an outage error, and skips the wait from then on', async () => {
    const { liveOrSaved, ApiError } = await load()
    const down = () => Promise.reject(new ApiError(502, 'HTTP_502', 'Bad gateway'))
    await expect(liveOrSaved(down, saved)).resolves.toBe('saved')
    const live = vi.fn(never)
    await expect(liveOrSaved(live, saved)).resolves.toBe('saved')
    expect(live).not.toHaveBeenCalled()
  })

  it('returns to live answers once a slow request comes back', async () => {
    const { liveOrSaved, PATIENCE_MS } = await load()
    let respond: (answer: string) => void = () => undefined
    const slow = new Promise<string>((resolve) => {
      respond = resolve
    })
    const first = liveOrSaved(() => slow, saved)
    await vi.advanceTimersByTimeAsync(PATIENCE_MS)
    await expect(first).resolves.toBe('saved')
    respond('live')
    await vi.advanceTimersByTimeAsync(0)
    await expect(liveOrSaved(() => Promise.resolve('live again'), saved)).resolves.toBe('live again')
  })

  it('passes real errors through: a missing product is a 404, not an outage', async () => {
    const { liveOrSaved, ApiError } = await load()
    const missing = () => Promise.reject(new ApiError(404, 'NOT_FOUND', 'Not found'))
    await expect(liveOrSaved(missing, saved)).rejects.toMatchObject({ status: 404 })
  })

  it('keeps waiting for the server when nothing is saved for the request', async () => {
    const { liveOrSaved, PATIENCE_MS } = await load()
    const slow = () => new Promise<string>((resolve) => setTimeout(() => resolve('live'), PATIENCE_MS * 3))
    const answer = liveOrSaved(slow, () => Promise.resolve(undefined))
    await vi.advanceTimersByTimeAsync(PATIENCE_MS * 3)
    await expect(answer).resolves.toBe('live')
  })

  describe('after the server has come back', () => {
    /** Goes away on a slow request, then returns when that request is answered. */
    async function returned() {
      const loaded = await load()
      const slow = () =>
        new Promise<string>((resolve) => setTimeout(() => resolve('live'), loaded.PATIENCE_MS + 100))
      const first = loaded.liveOrSaved(slow, saved)
      await vi.advanceTimersByTimeAsync(loaded.PATIENCE_MS + 100)
      await expect(first).resolves.toBe('saved')
      return loaded
    }

    it('waits for a slow request instead of switching back to the saved copy', async () => {
      const { liveOrSaved, PATIENCE_MS } = await returned()
      const slow = () => new Promise<string>((resolve) => setTimeout(() => resolve('live'), PATIENCE_MS * 4))
      const answer = liveOrSaved(slow, saved)
      await vi.advanceTimersByTimeAsync(PATIENCE_MS * 4)
      await expect(answer).resolves.toBe('live')
    })

    it('reports a 500 as an error instead of looping between live and saved', async () => {
      const { liveOrSaved, ApiError } = await returned()
      const broken = () => Promise.reject(new ApiError(500, 'INTERNAL', 'Something went wrong'))
      await expect(liveOrSaved(broken, saved)).rejects.toMatchObject({ status: 500 })
    })
  })
})
