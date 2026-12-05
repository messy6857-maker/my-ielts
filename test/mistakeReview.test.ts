import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMistakes } from '../src/composables/useStudyData'
import { effectiveReview, isMistakeDue, MISTAKE_REVIEW_PASSES, nextMistakeReview, reviewLabel } from '../src/utils/mistakeReview'

const DAY = 86400000

describe('mistake review schedule', () => {
  it('spaces correct answers 1, 3, 7 days and removes on the 4th', () => {
    const t = 1_000_000
    const r1 = nextMistakeReview(undefined, true, t)
    expect(r1).toEqual({ streak: 1, dueAt: t + DAY, at: t })
    const r2 = nextMistakeReview(r1 as any, true, t)
    expect((r2 as any).dueAt).toBe(t + 3 * DAY)
    const r3 = nextMistakeReview(r2 as any, true, t)
    expect((r3 as any).dueAt).toBe(t + 7 * DAY)
    expect(nextMistakeReview(r3 as any, true, t)).toBe('remove')
    expect(MISTAKE_REVIEW_PASSES).toBe(4)
  })
  it('a wrong answer starts over and is due now', () => {
    expect(nextMistakeReview({ streak: 2, dueAt: 9, at: 1 }, false, 5)).toEqual({ streak: 0, dueAt: 0, at: 5 })
  })
  it('a newer mistake voids the review', () => {
    const r = { streak: 2, dueAt: 100, at: 50 }
    expect(effectiveReview(r, 40)).toBe(r)
    expect(effectiveReview(r, 60)).toBeUndefined()
  })
  it('labels and due state', () => {
    const now = 0
    expect(isMistakeDue({}, now)).toBe(true)
    expect(isMistakeDue({
      review: { streak: 1, dueAt: DAY, at: 0 },
    }, now)).toBe(false)
    expect(reviewLabel({
      review: { streak: 1, dueAt: DAY, at: 0 },
    }, now)).toBe('明天复习 · 已连对 1/4')
    expect(reviewLabel({
      review: { streak: 2, dueAt: 3 * DAY, at: 0 },
    }, now)).toBe('3 天后复习 · 已连对 2/4')
    expect(reviewLabel({}, now)).toBe('')
    expect(reviewLabel({
      review: { streak: 0, dueAt: 0, at: 0 },
    }, now)).toBe('上次复习答错 · 待复习')
  })
})

describe('mistake store review', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.useRealTimers())
  it('keeps the mistake after a correct review and removes it after enough passes', () => {
    const m = useMistakes()
    m.addMistake('typing', { key: 'typing:review-me', title: 'review' })
    const find = () => m.mistakes.value.find(x => x.key === 'typing:review-me')
    const due = m.dueCount.value
    expect(m.recordMistakeReview('typing:review-me', true)).toBe(false)
    expect(find()?.review?.streak).toBe(1)
    expect(find()?.count).toBe(1)
    expect(m.dueCount.value).toBe(due - 1)
    m.recordMistakeReview('typing:review-me', false)
    expect(find()?.review?.streak).toBe(0)
    for (let i = 1; i < MISTAKE_REVIEW_PASSES; i++)
      expect(m.recordMistakeReview('typing:review-me', true)).toBe(false)
    expect(m.recordMistakeReview('typing:review-me', true)).toBe(true)
    expect(find()).toBeUndefined()
  })
  it('getting it wrong elsewhere again restarts the schedule', () => {
    const m = useMistakes()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T08:00:00'))
    m.addMistake('typing', { key: 'typing:again', title: 'again' })
    vi.setSystemTime(new Date('2026-12-01T09:00:00'))
    m.recordMistakeReview('typing:again', true)
    expect(m.mistakes.value.find(x => x.key === 'typing:again')?.review?.streak).toBe(1)
    vi.setSystemTime(new Date('2026-12-02T09:00:00'))
    m.addMistake('typing', { key: 'typing:again', title: 'again' })
    expect(m.mistakes.value.find(x => x.key === 'typing:again')?.review).toBeUndefined()
  })
})
