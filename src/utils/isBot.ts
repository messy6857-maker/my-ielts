// 搜索引擎爬虫、自动化测试浏览器：它们打开网站时常常不下载全部页面代码，
// 会冒出一堆“加载失败”，但不是真实用户遇到的问题。

const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|bingpreview|facebookexternalhit|yandex|baiduspider|bytespider|petalbot|semrush|ahrefs/i

export function isBot(nav: Pick<Navigator, 'userAgent'> & { webdriver?: boolean } | undefined = globalThis.navigator): boolean {
  if (!nav)
    return false
  if (nav.webdriver)
    return true
  return BOT_UA.test(nav.userAgent || '')
}
