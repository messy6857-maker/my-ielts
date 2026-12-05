import { readJson, writeJson } from '../composables/useAuth'
import { nsKey } from '../composables/useStudyData'

// 每日阅读“做过题”的标记：本设备、按账号存最近一篇做过题的文章日期，给首页清单打勾用。
// 只存本机（这个键不在同步列表里），换设备时首页这一项需要重新做一题才会勾上。
const BASE = 'daily_reading_done_v1'

export function markDailyReadingDone(date: string, owner?: string | null): void {
  if (date && readDailyReadingDone(owner) !== date)
    writeJson(nsKey(BASE, owner), date)
}

export function readDailyReadingDone(owner?: string | null): string | null {
  const v = readJson<unknown>(nsKey(BASE, owner), null)
  return typeof v === 'string'
    ? v
    : null
}
