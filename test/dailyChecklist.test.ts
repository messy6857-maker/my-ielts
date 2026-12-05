import { describe, expect, it } from 'vitest'
import { buildDailyChecklist, nextChecklistItem } from '../src/utils/dailyChecklist'

const base = {
  dueWords: 12,
  dueMistakes: 3,
  newWordsToday: 10,
  newWordGoal: 30,
  latestReading: '2026-12-05',
  readingDoneDate: '2026-12-04',
  studySeconds: 600,
  studyGoalSeconds: 1800,
}

describe('today checklist', () => {
  it('lists the five tasks with progress text', () => {
    const items = buildDailyChecklist(base)
    expect(items.map(i => i.id)).toEqual([
      'review',
      'mistakes',
      'new',
      'reading',
      'time',
    ])
    expect(items.every(i => !i.done)).toBe(true)
    expect(items[2].detail).toBe('今天 10 / 30，还差 20 个')
    expect(items[4].detail).toBe('10 / 30 分钟')
    expect(nextChecklistItem(items)?.id).toBe('review')
  })
  it('ticks finished tasks and moves the next step', () => {
    const items = buildDailyChecklist({
      ...base,
      dueWords: 0,
      dueMistakes: 0,
      readingDoneDate: '2026-12-05',
    })
    expect(items.filter(i => i.done).map(i => i.id)).toEqual(['review', 'mistakes', 'reading'])
    expect(nextChecklistItem(items)?.id).toBe('new')
  })
  it('all done; time has no link so it never becomes the next step', () => {
    const items = buildDailyChecklist({
      ...base,
      dueWords: 0,
      dueMistakes: 0,
      newWordsToday: 35,
      readingDoneDate: '2026-12-05',
      studySeconds: 1800,
    })
    expect(items.every(i => i.done)).toBe(true)
    expect(items[2].detail).toBe('今天 30 / 30')
    expect(nextChecklistItem(items)).toBeUndefined()
    expect(nextChecklistItem(buildDailyChecklist({
      ...base,
      dueWords: 0,
      dueMistakes: 0,
      newWordsToday: 30,
      readingDoneDate: '2026-12-05',
    }))).toBeUndefined()
  })
  it('no reading published yet', () => {
    const item = buildDailyChecklist({ ...base, latestReading: '' })[3]
    expect(item.done).toBe(false)
    expect(item.detail).toBe('今天的文章还没发布')
  })
})
