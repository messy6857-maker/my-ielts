/// <reference lib="webworker" />
// 离线用的 Service Worker（vite-plugin-pwa injectManifest 模式编译）。
// 1. 网站代码（所有 JS/CSS，含词库、每日阅读、真题文本）构建时列进预缓存，装好后断网也能打开；
// 2. 打开网页（导航请求）先走网络、3 秒没回应或断网才用缓存：每天早上新发的每日阅读联网时总是最新；
// 3. 媒体站上的单词发音、179 发音和图片第一次用到时存下来，之后直接读本地；
//    整章音频、模考听力这类几 MB 以上的大文件不缓存，照旧在线播放。
import { clientsClaim } from 'workbox-core'
import { CacheExpiration } from 'workbox-expiration'
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { createPartialResponse } from 'workbox-range-requests'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'
import { mediaCacheOf } from './utils/mediaCacheRules'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string, revision: string | null }> }

self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(new NavigationRoute(new NetworkFirst({
  cacheName: 'pages',
  networkTimeoutSeconds: 3,
  // 断网且还没缓存过这个页面（比如刚装好第一次离线打开）时，用预缓存里的 index.html
  plugins: [
    {
      handlerDidError: async () => (await matchPrecache('index.html')) ?? Response.error(),
    },
  ],
})))

const expirations = {
  'media-clips': new CacheExpiration('media-clips', { maxEntries: 3000, maxAgeSeconds: 180 * 86400 }),
  'media-images': new CacheExpiration('media-images', { maxEntries: 500, maxAgeSeconds: 180 * 86400 }),
}

registerRoute(
  ({ url }) => mediaCacheOf(url.href) !== null,
  async ({ request, url }) => {
    const name = mediaCacheOf(url.href)!
    const cache = await caches.open(name)
    // 按网址存，不带 Range 等请求头；<audio> 发来的是 Range 请求，取出来后再切成 206 部分响应
    let response = await cache.match(url.href)
    if (!response) {
      // 媒体站允许跨域（Access-Control-Allow-Origin: *），用 cors 取回才能读到内容、
      // 不会被浏览器按“不透明响应”多算配额
      const fresh = await fetch(url.href, { mode: 'cors', credentials: 'omit' })
      if (!fresh.ok)
        return fresh
      await cache.put(url.href, fresh.clone()).catch(() => {})
      response = fresh
    }
    const expiration = expirations[name]
    expiration.updateTimestamp(url.href).then(() => expiration.expireEntries()).catch(() => {})
    return request.headers.has('range')
      ? createPartialResponse(request, response)
      : response
  },
)
