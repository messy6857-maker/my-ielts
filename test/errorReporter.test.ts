import type { ErrorEvent } from '../src/utils/errorReporter'
import { describe, expect, it } from 'vitest'
import { createErrorReporter, pagePath } from '../src/utils/errorReporter'

function setup() {
  const sent: { events: ErrorEvent[], beacon: boolean }[] = []
  const timers: (() => void)[] = []
  const reporter = createErrorReporter({
    send: (events, beacon) => sent.push({ events, beacon }),
    page: () => 'https://messyey.com/ielts/#/study/learn?deck=corpus&token=secret',
    release: 'r1',
    ua: 'test-ua',
    setTimer: (fn) => {
      timers.push(fn)
      return timers.length
    },
  })
  return { reporter, sent, timers }
}

describe('error reporter', () => {
  it('keeps only the route path, without query parameters', () => {
    expect(pagePath('https://messyey.com/ielts/#/study/learn?deck=x&token=y')).toBe('/study/learn')
    expect(pagePath('https://x.com/ielts/index.html?a=1')).toBe('/ielts/index.html')
  })

  it('groups the same error and sends one batch after a delay', () => {
    const { reporter, sent, timers } = setup()
    reporter.reportError('error', new TypeError('x is undefined'))
    reporter.reportError('error', new TypeError('x is undefined'))
    reporter.report('request', 'GET /sync → HTTP 502')
    expect(sent).toHaveLength(0)
    expect(timers).toHaveLength(1)
    timers[0]()
    expect(sent).toHaveLength(1)
    const [first, second] = sent[0].events
    expect(first).toMatchObject({
      type: 'error',
      message: 'TypeError: x is undefined',
      count: 2,
      page: '/study/learn',
      release: 'r1',
    })
    expect(first.stack).toContain('TypeError')
    expect(second).toMatchObject({ type: 'request', count: 1 })
    expect(JSON.stringify(sent)).not.toContain('secret')
  })

  it('later reports only the extra count of an error kind already sent, a limited number of times', () => {
    const { reporter, sent, timers } = setup()
    reporter.report('vue', 'boom', { stack: 'at A', source: 'Comp' })
    timers[0]()
    expect(sent).toHaveLength(1)
    reporter.report('vue', 'boom')
    reporter.report('vue', 'boom')
    reporter.report('vue', 'boom')
    expect(timers).toHaveLength(2)
    timers[1]()
    expect(sent).toHaveLength(2)
    // 和第一次一样的 stack/source，服务器才会累加到同一组
    expect(sent[1].events).toEqual([
      { ...sent[0].events[0], count: 3 },
    ])
    for (let i = 0; i < 10; i++) {
      reporter.report('vue', 'boom')
      reporter.flush()
    }
    // 第一次 + 最多 5 次补报
    expect(sent).toHaveLength(6)
  })

  it('ignores noise from extensions, cross-origin scripts and media autoplay', () => {
    const { reporter, timers } = setup()
    reporter.report('error', 'Script error.')
    reporter.report('error', 'ResizeObserver loop completed with undelivered notifications.')
    reporter.report('promise', 'NotAllowedError: play() failed because the user didn\'t interact with the document first.')
    reporter.report('error', 'oops', { stack: 'at x (chrome-extension://abc/content.js:1:1)' })
    expect(timers).toHaveLength(0)
  })

  it('caps how many kinds one visit can report', () => {
    const { reporter, sent, timers } = setup()
    for (let i = 0; i < 100; i++)
      reporter.report('error', `kind ${i}`)
    timers[0]()
    timers[1]()
    const total = sent.flatMap(s => s.events).length
    expect(total).toBe(30)
    expect(sent[0].events).toHaveLength(20)
  })

  it('uses the beacon path when the page is being hidden', () => {
    const { reporter, sent } = setup()
    reporter.report('promise', 'late failure')
    reporter.flush(true)
    expect(sent[0].beacon).toBe(true)
  })
})
