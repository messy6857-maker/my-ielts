import type { App } from 'vue'
import type { Router } from 'vue-router'
import { SYNC_API_BASE } from '../sync-config'
import { isBot } from './isBot'

// 网站错误自动上报：页面脚本出错、Promise 没接住、Vue 组件出错、页面代码块加载失败、
// 请求同步服务器失败时，记下来发到同步服务器（/api/client-errors），在服务器的错误查看页里看。
// 不发任何个人信息：不带账号和 token；页面地址只留 # 后的路径（去掉 ? 后面的参数）。
// 同一种错误在一次打开里只累计次数，攒一会儿一起发；发过之后再出现，隔一阵补报新增的次数。
// 每次打开最多上报 MAX_KINDS 种，避免刷屏。

export type ErrorType = 'error' | 'promise' | 'vue' | 'resource' | 'request'

export interface ErrorEvent {
  type: ErrorType
  message: string
  stack?: string
  source?: string
  page: string
  release: string
  ua: string
  count: number
}

declare const __APP_BUILD__: number

const MAX_KINDS = 30
const MAX_BATCH = 20
const FLUSH_DELAY_MS = 5000
// 已经发过的错误又出现：攒 1 分钟再把新增次数补报一次，每种最多补报 MAX_RESENDS 次
const REPEAT_DELAY_MS = 60_000
const MAX_RESENDS = 5

// 浏览器插件、跨域脚本、浏览器自身的无害提示：不是网站的问题，不上报
const IGNORE_MESSAGES = [
  /^Script error\.?$/i,
  /ResizeObserver loop/i,
  /^AbortError/i,
  /The (?:operation|user) (?:was )?abort/i,
  /play\(\) request was interrupted/i,
  /play\(\) failed because the user didn't interact/i,
  /NotAllowedError/i,
]
const IGNORE_STACK = /(?:chrome|moz|safari(?:-web)?)-extension:\/\//i

export function pagePath(href: string): string {
  const hash = href.indexOf('#')
  const path = hash >= 0
    ? href.slice(hash + 1)
    : href.replace(/^https?:\/\/[^/]+/i, '')
  return (path.split('?')[0] || '/').slice(0, 200)
}

function errorText(reason: unknown): { message: string, stack?: string } {
  if (reason instanceof Error)
    return { message: `${reason.name}: ${reason.message}`, stack: reason.stack }
  if (typeof reason === 'string')
    return { message: reason }
  try {
    return { message: JSON.stringify(reason)?.slice(0, 300) || String(reason) }
  }
  catch {
    return {
      message: String(reason),
    }
  }
}

export interface ReporterOptions {
  send: (events: ErrorEvent[], beacon: boolean) => void
  page?: () => string
  release?: string
  ua?: string
  setTimer?: (fn: () => void, ms: number) => unknown
}

export function createErrorReporter(options: ReporterOptions) {
  const pending = new Map<string, ErrorEvent>()
  const seen = new Set<string>()
  // 发过的错误：留着原样（同样的 stack/source 服务器才归到同一组），补报时只改次数
  const sentEvents = new Map<string, ErrorEvent>()
  const resends = new Map<string, number>()
  let timer: unknown = null
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const keyOf = (ev: ErrorEvent) => `${ev.type}|${ev.message}`

  function flush(beacon = false) {
    timer = null
    if (!pending.size)
      return
    const batch = [
      ...pending.values(),
    ].slice(0, MAX_BATCH)
    for (const ev of batch) {
      const key = keyOf(ev)
      pending.delete(key)
      if (sentEvents.has(key))
        resends.set(key, (resends.get(key) ?? 0) + 1)
      else
        sentEvents.set(key, ev)
    }
    try {
      options.send(batch, beacon)
    }
    catch {}
    if (pending.size && !beacon)
      timer = setTimer(() => flush(), FLUSH_DELAY_MS)
  }

  function report(type: ErrorType, message: string, extra: { stack?: string, source?: string } = {}) {
    message = String(message || '').trim().slice(0, 500)
    if (!message || IGNORE_MESSAGES.some(re => re.test(message)))
      return
    if (extra.stack && IGNORE_STACK.test(extra.stack))
      return
    if (extra.source && IGNORE_STACK.test(extra.source))
      return
    const key = `${type}|${message}`
    const existing = pending.get(key)
    if (existing) {
      existing.count++
      return
    }
    const sentBefore = sentEvents.get(key)
    if (sentBefore) {
      // 这种错误本次已经发过：攒着新增次数，过一阵补报（补报次数有上限）
      if ((resends.get(key) ?? 0) >= MAX_RESENDS)
        return
      pending.set(key, { ...sentBefore, count: 1 })
      if (timer === null)
        timer = setTimer(() => flush(), REPEAT_DELAY_MS)
      return
    }
    if (seen.has(key))
      return
    if (seen.size >= MAX_KINDS)
      return
    seen.add(key)
    pending.set(key, {
      type,
      message,
      stack: extra.stack?.slice(0, 4000),
      source: extra.source?.split('?')[0].slice(0, 300),
      page: pagePath(options.page?.() ?? ''),
      release: options.release ?? '',
      ua: (options.ua ?? '').slice(0, 300),
      count: 1,
    })
    if (timer === null)
      timer = setTimer(() => flush(), FLUSH_DELAY_MS)
  }

  return {
    report,
    reportError(type: ErrorType, reason: unknown, source?: string) {
      const { message, stack } = errorText(reason)
      report(type, message, { stack, source })
    },
    flush,
  }
}

let installed: ReturnType<typeof createErrorReporter> | null = null
let nativeFetch: typeof fetch | null = null

function sendToServer(events: ErrorEvent[], beacon: boolean) {
  const url = `${SYNC_API_BASE}/client-errors`
  // text/plain：不触发跨域预检；页面关闭时用 sendBeacon 保证发出去
  const body = JSON.stringify({ events })
  if (beacon && typeof navigator.sendBeacon === 'function'
    && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) {
    return
  }
  nativeFetch?.(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
    keepalive: true,
    credentials: 'omit',
  }).catch(() => {})
}

export function installErrorReporter(app: App, router: Router): void {
  if (installed || !import.meta.env.PROD || !SYNC_API_BASE || typeof window === 'undefined')
    return
  // 搜索引擎爬虫、自动化浏览器的报错不是用户遇到的问题，不上报
  if (isBot())
    return
  const reporter = createErrorReporter({
    send: sendToServer,
    page: () => location.href,
    release: typeof __APP_BUILD__ === 'number'
      ? new Date(__APP_BUILD__).toISOString().slice(0, 16)
      : '',
    ua: navigator.userAgent,
  })
  installed = reporter

  // 脚本运行出错；捕获阶段还能拿到 <script>/<link> 等资源加载失败（这类事件不冒泡）
  window.addEventListener('error', (event) => {
    const target = event.target as Element | null
    if (target && target !== (window as unknown) && target instanceof Element) {
      const tag = target.tagName
      // <link rel="modulepreload"> 是提前下载，失败了真正用到时还会再下；
      // 真打不开页面时由下面的 router.onError 上报，这里不重复记
      const rel = tag === 'LINK'
        ? (target as HTMLLinkElement).rel
        : ''
      if (tag === 'SCRIPT' || (tag === 'LINK' && rel !== 'modulepreload' && rel !== 'prefetch')) {
        const src = (target as HTMLScriptElement).src || (target as HTMLLinkElement).href || ''
        reporter.report('resource', `${tag.toLowerCase()} 加载失败: ${src.replace(/^https?:\/\/[^/]+/, '').split('?')[0]}`, { source: src })
      }
      return
    }
    if (event.error) {
      reporter.reportError('error', event.error, event.filename)
    }
    else {
      reporter.report('error', event.message, {
        source: event.filename
          ? `${event.filename}:${event.lineno}:${event.colno}`
          : undefined,
      })
    }
  }, true)

  window.addEventListener('unhandledrejection', (event) => {
    reporter.reportError('promise', event.reason)
  })

  // 页面代码块下载失败（vite:preloadError）不在这里记：空闲预取失败无害，会在真正
  // 打开那个页面时重试；真打不开时错误会抛到 router.onError，在那里上报
  const previous = app.config.errorHandler
  app.config.errorHandler = (err, instance, info) => {
    const name = instance?.$options?.name || instance?.$options?.__name || ''
    const { message, stack } = errorText(err)
    reporter.report('vue', message, {
      stack,
      source: [name, info].filter(Boolean).join(' · '),
    })
    if (previous)
      previous(err, instance, info)
    else
      console.error(err)
  }

  router.onError((err) => {
    reporter.reportError('resource', err)
  })

  // 请求同步服务器失败（服务器 5xx 或在线时连不上）记一笔；离线时连不上是正常的，不记
  nativeFetch = window.fetch.bind(window)
  const errorUrl = `${SYNC_API_BASE}/client-errors`
  window.fetch = async (input, init) => {
    const url = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url
    const watched = url.startsWith(SYNC_API_BASE) && !url.startsWith(errorUrl)
    const method = (init?.method || (input instanceof Request
      ? input.method
      : 'GET')).toUpperCase()
    const route = watched
      ? url.slice(SYNC_API_BASE.length).split('?')[0]
      : ''
    try {
      const response = await nativeFetch!(input, init)
      if (watched && response.status >= 500)
        reporter.report('request', `${method} ${route} → HTTP ${response.status}`)
      return response
    }
    catch (err) {
      if (watched && navigator.onLine && !(err instanceof DOMException && err.name === 'AbortError'))
        reporter.report('request', `${method} ${route} → 连不上服务器`)
      throw err
    }
  }

  // 页面切到后台或关闭时把攒着的发出去
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden')
      reporter.flush(true)
  })
  window.addEventListener('pagehide', () => reporter.flush(true))
}
