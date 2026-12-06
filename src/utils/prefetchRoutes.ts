import type { RouteLocationRaw, Router } from 'vue-router'
import { isBot } from './isBot'

// 路由代码预取：每个页面是单独的 chunk，点进去才下载。线上每次请求往返约 0.4 秒，
// 进新页面要先等 页面 chunk → 它依赖的 chunk 这一串，所以提前把“下一步可能去的页面”下好：
// 1. 首屏空闲后，预取当前页面上所有站内链接指向的页面（头部导航、首页入口卡片等）；
// 2. 鼠标移上 / 手指按下 / 键盘聚焦某个链接时立刻预取它（比点击早 100~300ms）。
// 只下载页面代码，不下载词库、真题等大数据；省流量模式和 2G 网络下不做空闲预取。

type LazyComponent = () => Promise<unknown>

const done = new Set<LazyComponent>()
const IDLE_DELAY_MS = 1500

/** 网络是否适合空闲时批量预取 */
export function canIdlePrefetch(nav: Navigator | undefined = globalThis.navigator): boolean {
  // 爬虫不需要预取，省得它一次下几十个页面代码（也会被它中途丢掉、误报加载失败）
  if (isBot(nav))
    return false
  const conn = (nav as Navigator & { connection?: { saveData?: boolean, effectiveType?: string } } | undefined)?.connection
  if (!conn)
    return true
  if (conn.saveData)
    return false
  return !/(?:^|-)2g$/.test(conn.effectiveType ?? '')
}

/** 预取一个站内地址对应的页面代码；已预取过或不是懒加载页面时什么也不做 */
export function prefetchRoute(router: Router, to: RouteLocationRaw): void {
  let matched
  try {
    matched = router.resolve(to).matched
  }
  catch {
    return
  }
  for (const record of matched) {
    for (const component of Object.values(record.components ?? {})) {
      // 懒加载页面在 vue-router 里是一个返回 import() 的函数；已加载过的是组件对象
      if (typeof component !== 'function' || 'displayName' in component || done.has(component as LazyComponent))
        continue
      done.add(component as LazyComponent)
      ;(component as LazyComponent)().catch(() => done.delete(component as LazyComponent))
    }
  }
}

/** 把 <a href="#/xxx"> 换成路由地址；站外链接返回 null */
export function hrefToRoute(href: string | null): string | null {
  if (!href)
    return null
  const i = href.indexOf('#/')
  if (i < 0)
    return null
  // 只认本站：形如 "#/x"、"./#/x" 或同源完整地址
  const before = href.slice(0, i)
  if (before && !before.startsWith('.') && !before.startsWith('/') && !before.startsWith(globalThis.location?.origin ?? '\u0000'))
    return null
  return href.slice(i + 1)
}

function onIntent(router: Router, event: Event) {
  const link = (event.target as Element | null)?.closest?.('a[href]')
  const route = hrefToRoute(link?.getAttribute('href') ?? null)
  if (route)
    prefetchRoute(router, route)
}

const idle: (cb: () => void) => void = cb =>
  'requestIdleCallback' in globalThis
    ? (globalThis as unknown as { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback(cb, { timeout: 3000 })
    : setTimeout(cb, 1500)

/** 在 app.mount 之后调用一次 */
export function installRoutePrefetch(router: Router, root: Document = document): void {
  const handler = (event: Event) => onIntent(router, event)
  root.addEventListener('pointerover', handler, { passive: true })
  root.addEventListener('touchstart', handler, { passive: true })
  root.addEventListener('focusin', handler)

  // 每次进入页面后，等它自己的数据（词表、真题等）先下完，再空闲预取页面上出现的站内链接，
  // 免得预取抢了当前页面的带宽
  router.afterEach((_to, _from, failure) => {
    if (failure || !canIdlePrefetch())
      return
    setTimeout(() => idle(() => {
      root.querySelectorAll('a[href]').forEach((a) => {
        const route = hrefToRoute(a.getAttribute('href'))
        if (route)
          prefetchRoute(router, route)
      })
    }), IDLE_DELAY_MS)
  })
}
