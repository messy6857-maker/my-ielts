// 上线前检查：用真实浏览器打开 dist 里的每个页面，把按钮、页签、输入框都点一遍，出错就以非零状态退出。
// 用法：pnpm build && pnpm check:pages
//   ONLY=正则      只查地址匹配的页面（如 ONLY=reading）
//   CHROME_PATH=…  指定浏览器；不填用系统里的 Chrome，没有再用 Playwright 自带的
//   DIST=目录      检查别的构建目录
//   VERBOSE=1      列出点了哪些地方、哪些没点到
//
// 每日阅读靠每天的自动部署更新，误报会让当天内容上不了线，所以：
// - 不访问外网：发音、图片、同步服务器都在本地模拟，外面的网络好坏不影响结果；
// - 随机数固定，同样的代码点出来的过程基本一样；
// - 出错的页面换全新的浏览器环境重查，连续 3 次都出错才算失败，偶尔一次只给警告。
import { Buffer } from 'node:buffer'
import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright-core'

const DIST = resolve(process.env.DIST ?? 'dist')
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null
const WORKERS = 4
const ATTEMPTS = 3
const MAX_CLICKS = 45
const PAGE_BUDGET_MS = 12_000
const MAX_FAILURES = 6 // 坏了这么多页就不用再查下去了
const HANG_MS = 15_000
const BASE = '/ielts/' // 和线上一样放在子目录，写死根路径的资源会被查出来

// ---------- 页面清单：从 src/pages 自动生成，新加的页面不用登记 ----------
const pageFiles = readdirSync('src/pages', { recursive: true })
  .map(f => String(f).split(sep).join('/'))
  // 大写开头的是页面里用的组件，[...all] 是“页面不存在”
  .filter(f => f.endsWith('.vue') && !/^[A-Z[]/.test(f.split('/').pop()))
const routePaths = pageFiles.map(f => `/${f.replace(/\.vue$/, '').replace(/(?:^|\/)index$/, '')}`).sort()
// main.ts 里的旧地址跳转，也要能打开
const redirects = [...readFileSync('src/main.ts', 'utf8').matchAll(/\{\s*path: '(\/[^']+)',\s*redirect/g)].map(m => m[1])
// 同一页面里值得单独打开的状态
const variants = [
  '/?from=check',
  '/ielts/guide?part=reading',
  '/ielts/guide?part=writing',
  '/ielts/guide?part=speaking',
  '/study/learn?start=1',
  '/study/learn?deck=custom',
  '/study/review?start=1',
  '/writing?tab=essay-big',
  '/writing?tab=essay-small',
]
const known = new Set([...routePaths, ...redirects])
const targets = [...routePaths, ...redirects, ...variants].filter(p => !ONLY || ONLY.test(p))
if (routePaths.length < 20)
  throw new Error(`只找到 ${routePaths.length} 个页面，页面清单不对`)
if (!targets.length)
  throw new Error('没有匹配的页面')

// ---------- 本地服务器：缺文件就是 404，不像 vite preview 那样拿首页顶替 ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = join(DIST, path.endsWith('/') ? `${path.slice(BASE.length)}index.html` : path.slice(BASE.length))
  try {
    if (!path.startsWith(BASE) || !file.startsWith(DIST + sep))
      throw new Error('outside')
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body)
  }
  catch {
    res.writeHead(404).end('not found')
  }
})
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
const ORIGIN = `http://127.0.0.1:${server.address().port}`

// ---------- 外网一律模拟 ----------
const SILENCE = (() => { // 0.2 秒静音 wav
  const data = 1600
  const b = Buffer.alloc(44 + data, 128)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + data, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24)
  b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32)
  b.writeUInt16LE(8, 34)
  b.write('data', 36)
  b.writeUInt32LE(data, 40)
  return b
})()
const IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>'
function mockExternal(route) {
  const request = route.request()
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
  if (request.method() === 'OPTIONS')
    return route.fulfill({ status: 204, headers })
  if (request.resourceType() === 'image')
    return route.fulfill({ contentType: 'image/svg+xml', headers, body: IMAGE })
  if (request.resourceType() === 'media' || /\.(?:mp3|wav|m4a|ogg)(?:\?|$)|dictvoice/.test(request.url()))
    return route.fulfill({ contentType: 'audio/wav', headers, body: SILENCE })
  if (request.isNavigationRequest())
    return route.fulfill({ contentType: 'text/html', body: '<title>external</title>' })
  return route.fulfill({ status: 503, contentType: 'application/json', headers, body: '{"ok":false,"error":"offline check"}' })
}

// ---------- 浏览器 ----------
async function launch() {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio']
  const choices = process.env.CHROME_PATH
    ? [{ executablePath: process.env.CHROME_PATH }]
    : [{ channel: 'chrome' }, {}]
  let last
  for (let i = 0; i < 3; i++) {
    for (const choice of choices) {
      try {
        return await chromium.launch({ ...choice, args })
      }
      catch (e) {
        last = e
      }
    }
  }
  throw last
}
const browser = await launch()

const VIEWS = {
  电脑: { viewport: { width: 1280, height: 900 } },
  手机: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}

// 在页面里运行：挑下一个还没点过的控件，打上标记。同一种结构的（如单词表每行的按钮）只点前几个
function pickNext() {
  const state = window.__check ??= { done: new WeakSet(), kinds: new Map() }
  document.querySelector('[data-check-next]')?.removeAttribute('data-check-next')
  const shown = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 0
  const dialog = [...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].find(shown)
    ?? document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find((el) => { // 看大图这类铺满屏幕的层
      const box = el.getBoundingClientRect()
      return getComputedStyle(el).position === 'fixed' && box.width >= innerWidth * 0.95 && box.height >= innerHeight * 0.95
    })
  const all = [...(dialog ?? document).querySelectorAll('button,[role=button],[role=tab],summary,select,input,textarea,[class*=cursor-pointer]')]
  let leaving = null // 会离开当前状态的按钮（返回、交卷等）留到最后点，先把眼前的内容点完
  for (const el of all) {
    // 顶部导航每页都一样，只在首页点
    if (!dialog && el.closest('header') && !/^#\/?(?:\?|$)/.test(location.hash))
      continue
    if (el.closest('a[href]') || (el.tagName === 'LABEL' && el.control))
      continue // 链接单独核对；label 由它对应的输入框代表
    if (state.done.has(el) || el.disabled || el.readOnly || el.type === 'file' || el.closest('[inert]') || !shown(el))
      continue
    const text = (el.getAttribute('aria-label') || el.innerText || el.placeholder || '').trim().replace(/\d+/g, '#').slice(0, 30)
    const shape = `${el.tagName}|${el.parentElement?.className}|${el.parentElement?.parentElement?.className}`
    const exact = `${shape}|${text}`
    const kind = state.kinds
    if ((kind.get(shape) ?? 0) >= 8 || (kind.get(exact) ?? 0) >= 2)
      continue
    if (/返回|换一|退出|交卷|提交|结束|完成|关闭|清空|重置|删除|重新|缩小/.test(text)) {
      leaving ??= { el, text, shape, exact }
      continue
    }
    return choose(el, text, shape, exact)
  }
  return leaving && choose(leaving.el, leaving.text, leaving.shape, leaving.exact)

  function choose(el, text, shape, exact) {
    const kind = state.kinds
    kind.set(shape, (kind.get(shape) ?? 0) + 1)
    kind.set(exact, (kind.get(exact) ?? 0) + 1)
    state.done.add(el)
    el.setAttribute('data-check-next', '')
    const typed = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color'].includes(el.type))
    const action = el.tagName === 'SELECT'
      ? 'select'
      : typed ? 'text' : ['checkbox', 'radio'].includes(el.type) ? 'toggle' : el.type === 'range' ? 'range' : 'click'
    return { name: text || el.tagName.toLowerCase(), kind: action, inputType: el.type }
  }
}

const withTimeout = (promise, ms, message) => {
  let timer
  return Promise.race([
    promise,
    new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(message)), ms) }),
  ]).finally(() => clearTimeout(timer))
}

async function visit(path, view, storage) {
  const problems = new Set()
  let doing = '打开页面'
  let clicks = 0
  const report = message => problems.add(`${doing}：${String(message).split('\n').slice(0, 4).join(' | ').slice(0, 600)}`)
  const context = await browser.newContext({ ...VIEWS[view], locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' })
  try {
    await context.route(url => url.origin !== ORIGIN, mockExternal)
    await context.addInitScript((storage) => {
      if (!location.protocol.startsWith('http'))
        return
      let seed = 42
      Math.random = () => {
        seed = (seed + 0x6D2B79F5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      if (storage && !sessionStorage.getItem('__check')) {
        for (const [k, v] of Object.entries(storage))
          localStorage.setItem(k, v)
      }
      sessionStorage.setItem('__check', '1')
    }, storage)
    const page = await context.newPage()
    context.on('page', p => p !== page && p.close().catch(() => {}))
    page.on('dialog', d => d.accept().catch(() => {}))
    page.on('pageerror', e => report(`脚本出错 ${e.stack || e.message}`))
    page.on('crash', () => report('页面崩溃'))
    page.on('console', (m) => {
      // 资源加载失败另外按响应状态判断，这里只管代码打出来的错误
      if (m.type() === 'error' && !/^Failed to load resource|blocked by CORS/.test(m.text()))
        report(`控制台报错 ${m.text()}`)
    })
    page.on('response', (r) => {
      if (r.url().startsWith(ORIGIN) && r.status() >= 400)
        report(`缺少文件 ${r.url().slice(ORIGIN.length)}（HTTP ${r.status()}）`)
    })

    const open = async () => {
      await page.goto('about:blank')
      await page.goto(`${ORIGIN}${BASE}#${path}`, { timeout: 30_000 })
      await page.waitForFunction(() => {
        // 去掉每页都有的头部和页脚，剩下的才是这个页面自己的内容
        const text = el => el?.innerText.trim().length ?? 0
        const app = document.querySelector('#app')
        const shared = [...document.querySelectorAll('#app > header, #app > nav, #app > footer, #app > aside')]
        return text(app) - shared.reduce((n, el) => n + text(el), 0) >= 20
      }, null, { timeout: 12_000 })
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    }
    try {
      await open()
    }
    catch (e) {
      report(`页面没有显示内容（${e.message.split('\n')[0]}）`)
      return { problems: [...problems], clicks }
    }
    if (await page.getByText('哎呀，这个链接好像走错了路').count())
      report('显示“页面不存在”')
    const landed = new URL(page.url()).hash.split('?')[0]

    // 站内链接都要指向存在的页面
    const checkLinks = async () => {
      const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="#/"]')].map(a => a.getAttribute('href')))])
      for (const href of hrefs) {
        const to = decodeURIComponent(href.slice(href.indexOf('#') + 1).split(/[?#]/)[0]).replace(/(.)\/$/, '$1')
        if (!href.startsWith('http') && !known.has(to))
          report(`链接指向不存在的页面 ${href}`)
      }
    }
    await checkLinks()
    // 旧地址只要能跳到对的页面；目标页面自己会被点
    if (redirects.includes(path))
      return { problems: [...problems], clicks }

    const end = Date.now() + PAGE_BUDGET_MS
    while (clicks < MAX_CLICKS && Date.now() < end) {
      let next
      try {
        next = await withTimeout(page.evaluate(pickNext), HANG_MS, '页面卡死，没有反应')
      }
      catch (e) {
        if (!/Execution context was destroyed|navigation/.test(e.message)) {
          report(e.message)
          break
        }
        await page.waitForLoadState()
        continue
      }
      if (!next)
        break
      doing = `点「${next.name.replace(/\s+/g, ' ')}」`
      const el = page.locator('[data-check-next]')
      try {
        if (next.kind === 'select') {
          const values = await el.evaluate(s => [...s.options].filter(o => !o.disabled).map(o => o.value))
          await el.selectOption(values.at(-1), { timeout: 1000 })
        }
        else if (next.kind === 'text') {
          const sample = { number: '5', date: '2026-01-01', time: '10:00', email: 'check@example.com' }[next.inputType] ?? 'apple'
          await el.fill(sample, { timeout: 1000 })
          await el.press('Enter', { timeout: 1000 })
        }
        else if (next.kind === 'range') {
          await el.press('ArrowRight', { timeout: 1000 })
        }
        else if (next.kind === 'toggle') {
          // 开关的真输入框常常藏在样式下面，鼠标点不到，直接触发
          await el.evaluate(input => input.click(), null, { timeout: 1000 })
        }
        else {
          await el.click({ timeout: 1000 })
        }
        clicks++
        if (process.env.VERBOSE)
          console.log(`    ${view} ${path} ${doing}`)
      }
      catch (e) {
        // 被别的东西挡住、点之前已经消失：不算网站出错
        if (process.env.VERBOSE)
          console.log(`    ${view} ${path} ${doing} 没点到 ${e.message.replace(/\s+/g, ' ').slice(-250)}`)
        continue
      }
      await page.waitForTimeout(40)
      if (new URL(page.url()).hash.split('?')[0] !== landed) {
        // 跳到别的页面了：等它加载完（出错照样记），再回来接着点
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
        const done = await page.evaluate(() => [...(window.__check?.kinds ?? [])])
        doing = `${doing}后返回`
        await open()
        await page.evaluate((kinds) => { window.__check = { done: new WeakSet(), kinds: new Map(kinds) } }, done)
      }
    }
    await withTimeout(checkLinks(), HANG_MS, '页面卡死，没有反应')
    await page.waitForTimeout(150)
    const left = await page.evaluate(() => ({ ...localStorage }))
    return { problems: [...problems], clicks, storage: left }
  }
  catch (e) {
    report(`检查中断 ${e.message}`)
    return { problems: [...problems], clicks }
  }
  finally {
    await context.close().catch(() => {})
  }
}

// ---------- 两轮：先以新用户在电脑上查；再带着第一轮留下的学习记录在手机上查 ----------
const started = Date.now()
const failures = []
const warnings = []
let totalClicks = 0
const records = {}

async function checkOne(path, view, storage) {
  const t = Date.now()
  let first
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const result = await visit(path, view, storage)
    if (attempt === 1 && result.storage)
      records[path] = result.storage
    if (!result.problems.length) {
      totalClicks += result.clicks
      console.log(`${first ? '△' : '✓'} ${view} ${path}（点了 ${result.clicks} 处，${((Date.now() - t) / 1000).toFixed(1)} 秒）`)
      if (first)
        warnings.push({ path, view, problems: first })
      return
    }
    first ??= result.problems
    if (attempt === ATTEMPTS) {
      console.log(`✗ ${view} ${path}`)
      for (const p of result.problems)
        console.log(`    ${p}`)
      failures.push({ path, view, problems: result.problems })
    }
  }
}

async function round(view, storage) {
  const queue = [...targets]
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (queue.length && failures.length < MAX_FAILURES)
      await checkOne(queue.shift(), view, storage)
  }))
}

await round('电脑')
const merged = {}
for (const path of targets) {
  for (const [k, v] of Object.entries(records[path] ?? {})) {
    if (!/session|token/i.test(k))
      merged[k] ??= v
  }
}
await round('手机', merged)
await browser.close()
server.close()

if (!ONLY && totalClicks < 300 && !failures.length)
  failures.push({ path: '全部', view: '检查工具', problems: [`一共只点了 ${totalClicks} 处，检查没有真正进行`] })

const line = f => `${f.view} ${f.path} — ${f.problems.join('；')}`
const escape = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
if (process.env.GITHUB_ACTIONS) {
  for (const f of failures)
    console.log(`::error title=页面检查没通过::${escape(line(f))}`)
  for (const w of warnings)
    console.log(`::warning title=偶尔出错，重试后正常::${escape(line(w))}`)
}
const summary = `${failures.length ? '页面检查没通过，不会上线' : '页面检查通过'}：${targets.length} 个地址，电脑和手机各一遍，点了 ${totalClicks} 处，用时 ${Math.round((Date.now() - started) / 1000)} 秒`
console.log(summary)
for (const w of warnings)
  console.log(`重试后正常：${line(w)}`)
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### ${summary}`, ...failures.map(f => `- ❌ ${line(f)}`), ...warnings.map(w => `- ⚠️ 重试后正常：${line(w)}`), ''].join('\n'))
process.exit(failures.length ? 1 : 0)
