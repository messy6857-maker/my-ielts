// 错词本按记忆曲线复习（第 4 轮）。
// 复习里答对后不再立刻移出：隔 1 天、3 天、7 天各再考一次，三次都答对（加上第一次共连对 4 次）才移出。
// 中间答错一次就从头来；在别处又做错（错题记录更新）也从头来。
// 复习进度存在本设备自己的错题分片里（mistake_parts_v2 的 review 字段），
// 跨设备同步后取最近一次复习的记录，不需要新的同步表。

export const MISTAKE_REVIEW_INTERVALS_DAYS = [1, 3, 7] as const
/** 连对几次移出错词本 */
export const MISTAKE_REVIEW_PASSES = MISTAKE_REVIEW_INTERVALS_DAYS.length + 1
const DAY = 86400000

export interface MistakeReview {
  /** 连续答对次数 */
  streak: number
  /** 下次该复习的时间（毫秒）；0 = 现在就该复习 */
  dueAt: number
  /** 这次复习的时间 */
  at: number
}

export function nextMistakeReview(
  prev: MistakeReview | undefined,
  correct: boolean,
  now = Date.now(),
): MistakeReview | 'remove' {
  if (!correct)
    return { streak: 0, dueAt: 0, at: now }
  const streak = (prev?.streak ?? 0) + 1
  if (streak >= MISTAKE_REVIEW_PASSES)
    return 'remove'
  return { streak, dueAt: now + MISTAKE_REVIEW_INTERVALS_DAYS[streak - 1] * DAY, at: now }
}

/** 复习记录还算数吗：之后又做错（lastAt 更新）就作废 */
export function effectiveReview(review: MistakeReview | undefined, lastAt: number): MistakeReview | undefined {
  return review && review.at >= lastAt
    ? review
    : undefined
}

export function isMistakeDue(item: { review?: MistakeReview }, now = Date.now()): boolean {
  return !item.review || item.review.dueAt <= now
}

/** 列表里显示的复习状态，比如“3 天后复习 · 已连对 2/4” */
export function reviewLabel(item: { review?: MistakeReview }, now = Date.now()): string {
  const r = item.review
  if (!r)
    return ''
  if (r.streak === 0)
    return '上次复习答错 · 待复习'
  const progress = `已连对 ${r.streak}/${MISTAKE_REVIEW_PASSES}`
  if (r.dueAt <= now)
    return `今天复习 · ${progress}`
  const days = Math.ceil((r.dueAt - now) / DAY)
  return `${days === 1
    ? '明天'
    : `${days} 天后`}复习 · ${progress}`
}
