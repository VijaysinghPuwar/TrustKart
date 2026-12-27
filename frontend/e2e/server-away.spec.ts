import { expect, test, type Page } from '@playwright/test'

/**
 * The API sleeps on its free plan and has been down for longer. Visitors must still be able to browse the store, must
 * never act on a product id from the saved copy, and must get the live store back without reloading.
 */
const NOTICE = /browse a saved copy of the catalog/

async function takeServerAway(page: Page, how: 'refuses' | 'hangs') {
  await page.route('**/api/**', (route) => (how === 'refuses' ? route.abort() : undefined))
}

for (const how of ['refuses', 'hangs'] as const) {
  test(`the store can be browsed while the server ${how}`, async ({ page }) => {
    await takeServerAway(page, how)
    await page.goto('/')
    await expect(page.getByText(NOTICE)).toBeVisible()
    await expect(page.locator('#deals').getByRole('article').first()).toBeVisible()

    await page.goto('/search?q=gaming+laptop+under+%242000')
    await expect(page.getByText(/^\d+ results?$/)).toBeVisible()
    await page.getByRole('article').first().getByRole('heading').getByRole('link').click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'About this product' })).toBeVisible()
  })
}

test('nothing can be bought from the saved copy, and the live store takes over when the server returns', async ({
  page,
}) => {
  await takeServerAway(page, 'refuses')
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(r.url())
  })
  await page.goto('/p/apple-iphone-18-pro')
  const add = page.getByRole('main').getByRole('button', { name: 'Add to cart', exact: true }).first()
  await add.click()
  await expect(page.getByText('The store server is still starting. Try again in a moment.')).toBeVisible()
  expect(writes).toEqual([])

  await page.unroute('**/api/**')
  await expect(page.getByText(NOTICE)).toBeHidden({ timeout: 15_000 })
  await add.click()
  await expect(page.getByText(/^Added to cart/)).toBeVisible()
  const response = await page.request.get('/api/v1/cart')
  const cart = (await response.json()) as { items: { product: { slug: string } }[] }
  expect(cart.items.map((i) => i.product.slug)).toEqual(['apple-iphone-18-pro'])
})
