import { describe, expect, it } from 'vitest'
import { difficultyFromEase, easeFromDifficulty, fsrsStateOf, gradeSchedule } from '../src/composables/useSpacedRepetition'
import { initState, intervalFor, nextState, retrievability } from '../src/utils/fsrs'

const DAY = 86_400_000
const now = 1_700_000_000_000

describe('fsrs core', () => {
  it('interval equals stability at 90% retention', () => {
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 5)
    expect(intervalFor(10)).toBeCloseTo(10, 5)
  })
  it('success grows stability, failure shrinks it', () => {
    const s0 = initState(3)
    const good = nextState(s0, 3, 3)
    const again = nextState(good, 1, good.s)
    expect(good.s).toBeGreaterThan(s0.s)
    expect(again.s).toBeLessThan(good.s)
    expect(again.d).toBeGreaterThan(good.d)
  })
  it('good streak keeps growing the interval', () => {
    let s = gradeSchedule(undefined, 5, now)
    const intervals = [s.interval]
    for (let i = 0; i < 4; i++) {
      s = gradeSchedule(s, 5, s.dueAt)
      intervals.push(s.interval)
    }
    for (let i = 1; i < intervals.length; i++)
      expect(intervals[i]).toBeGreaterThan(intervals[i - 1])
  })
})

describe('compatible with old (SM-2) records', () => {
  const legacy = {
    ease: 2.5,
    interval: 20,
    dueAt: now,
    reps: 4,
    lapses: 1,
  }
  it('derives a state from interval and ease', () => {
    const st = fsrsStateOf(legacy)
    expect(st.s).toBe(20)
    expect(st.d).toBeCloseTo(5)
    expect(easeFromDifficulty(difficultyFromEase(2.2))).toBeCloseTo(2.2)
  })
  it('a well-known word stays well-known after the upgrade', () => {
    const next = gradeSchedule(legacy, 5, now)
    expect(next.interval).toBeGreaterThan(legacy.interval)
    expect(next.reps).toBe(5)
    expect(next.lapses).toBe(1)
  })
  it('keeps every old field so old clients and the server still work', () => {
    const next = gradeSchedule(legacy, 3, now)
    for (const k of [
      'ease',
      'interval',
      'dueAt',
      'reps',
      'lapses',
    ])
      expect(Number.isFinite((next as any)[k])).toBe(true)
    // 服务端和统计用 dueAt - interval 反推复习时间
    expect(next.dueAt - next.interval * DAY).toBe(now)
    expect(next.ease).toBeGreaterThanOrEqual(1.3)
    expect(next.ease).toBeLessThanOrEqual(3)
  })
  it('an old client rewriting the record drops s/d; the next review re-derives them', () => {
    const fsrs = gradeSchedule(legacy, 5, now)
    const { s: _s, d: _d, ...oldStyle } = fsrs
    const st = fsrsStateOf(oldStyle)
    expect(st.s).toBe(fsrs.interval)
  })
})
