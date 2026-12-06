import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { canIdlePrefetch, hrefToRoute, prefetchRoute } from '../src/utils/prefetchRoutes'

describe('route prefetch', () => {
  it('maps in-site hash links and ignores external ones', () => {
    expect(hrefToRoute('#/study/learn?deck=corpus')).toBe('/study/learn?deck=corpus')
    expect(hrefToRoute('./#/vocabulary')).toBe('/vocabulary')
    expect(hrefToRoute('https://github.com/x#/y')).toBeNull()
    expect(hrefToRoute('/plain')).toBeNull()
    expect(hrefToRoute(null)).toBeNull()
  })

  it('loads a lazy page once and skips unknown routes', async () => {
    const loader = vi.fn(() => Promise.resolve({ default: {} }))
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/a', component: loader },
        {
          path: '/:all(.*)',
          component: {
            render: () => null,
          },
        },
      ],
    })
    prefetchRoute(router, '/a')
    prefetchRoute(router, '/a?x=1')
    prefetchRoute(router, '/nope')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('skips idle prefetch on save-data and 2g', () => {
    expect(canIdlePrefetch({
      connection: { saveData: true },
    } as any)).toBe(false)
    expect(canIdlePrefetch({
      connection: { effectiveType: 'slow-2g' },
    } as any)).toBe(false)
    expect(canIdlePrefetch({
      connection: { effectiveType: '4g' },
    } as any)).toBe(true)
    expect(canIdlePrefetch({} as any)).toBe(true)
  })
})

it('does not idle-prefetch for search engine crawlers or automated browsers', () => {
  expect(canIdlePrefetch({ userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/136.0.0.0 Safari/537.36' } as any)).toBe(false)
  expect(canIdlePrefetch({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:102.0) Gecko/20100101 Firefox/102.0', webdriver: true } as any)).toBe(false)
  expect(canIdlePrefetch({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } as any)).toBe(true)
})
