import { countOf } from './countOf'

it('matches the noun to the count', () => {
  expect([0, 1, 2, 2201].map((n) => countOf(n, 'item'))).toEqual([
    '0 items',
    '1 item',
    '2 items',
    '2,201 items',
  ])
})
