import { appOutdated } from '../composables/useAppUpdate'
import { isNativeApp } from '../composables/useAudio'

// 注册离线用的 Service Worker（只在正式构建的网页版；安卓 App 本来就带着全部代码）。
// 新版装好并接管页面时，用现有的“网站已更新，请刷新”提示告诉还开着的旧页面。
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || isNativeApp() || !('serviceWorker' in navigator))
    return
  // 第一次安装时 SW 接管页面也会触发 controllerchange，那不算新版；之后再换才是
  let hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController)
      appOutdated.value = true
    hadController = true
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((registration) => {
      // 网页一直开着（比如手机后台）时，切回来顺便检查一次有没有新版（每日阅读每天早上更新）
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible')
          registration.update().catch(() => {})
      })
    }).catch(() => {})
  })
}
