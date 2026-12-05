// 单词间隔重复：FSRS-5（见 utils/fsrs.ts），2026-12 起替换原来的简化 SM-2
// 认识 / 模糊 -> 按记忆模型排到保持率约 90% 的那天；不认识 -> 本轮内马上再见
// 调度数据按账号隔离存储
import type { FsrsRating, FsrsState } from '../utils/fsrs'
import { computed } from 'vue'
import { FSRS_W, initState, intervalFor, MAX_INTERVAL_DAYS, nextState } from '../utils/fsrs'
import { migrateCheckins } from '../utils/migrateStudy'
import { useAuth } from './useAuth'
import { useDailyStore } from './useDailyStore'
import { useRecordMap } from './useRecordData'

export interface WordSchedule {
  ease: number // 记忆强度系数（由 FSRS 难度换算，给统计和旧版客户端用）
  interval: number // 下次复习间隔（天）；dueAt - interval 天 = 上次复习时间（服务端统计也这么算）
  dueAt: number // 到期时间戳（毫秒）
  reps: number // 连续答对次数
  lapses: number // 累计答错次数
  /** FSRS 稳定性（天）。旧版客户端写的记录没有，读的时候从 interval/ease 换算 */
  s?: number
  /** FSRS 难度 1~10 */
  d?: number
}
// 5 = 认识，3 = 模糊，0 = 不认识
export type Grade = 0 | 3 | 5
const DAY = 86400000
function todayStr(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() - offset)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

const RATING: Record<Grade, FsrsRating> = { 0: 1, 3: 2, 5: 3 }

/** 难度（1~10）和旧字段 ease（1.3~3）互相换算：默认难度 5 ≈ ease 2.5 */
export function easeFromDifficulty(d: number): number {
  return Math.min(3, Math.max(1.3, 2.5 - (d - 5) * 0.3))
}
export function difficultyFromEase(ease: number): number {
  return Math.min(10, Math.max(1, 5 + (2.5 - ease) / 0.3))
}

/**
 * 读出一条复习记录的 FSRS 状态。新记录直接用 s/d；
 * 旧版（SM-2）记录或旧版客户端刚写过的记录没有 s/d，用“上次间隔 ≈ 稳定性、ease 换算难度”估一个，
 * 这样升级后不会把已经背熟的词打回原形，也不会让还不熟的词突然排到很久以后。
 */
export function fsrsStateOf(prev: WordSchedule): FsrsState {
  if (Number.isFinite(prev.s) && Number.isFinite(prev.d) && prev.s! > 0)
    return { s: prev.s!, d: prev.d! }
  const interval = Number.isFinite(prev.interval)
    ? prev.interval
    : 0
  return {
    s: Math.max(FSRS_W[0], interval),
    d: difficultyFromEase(Number.isFinite(prev.ease)
      ? prev.ease
      : 2.5),
  }
}

/** 自评一次后的新复习记录（FSRS-5）。字段与旧版兼容：旧版客户端照样能读写 */
export function gradeSchedule(
  prev: WordSchedule | undefined,
  grade: Grade,
  now = Date.now(),
): WordSchedule {
  const g = RATING[grade]
  let state: FsrsState
  if (!prev) {
    state = initState(g)
  }
  else {
    const lastAt = prev.dueAt - (prev.interval || 0) * DAY
    const elapsed = Number.isFinite(lastAt)
      ? (now - lastAt) / DAY
      : 0
    state = nextState(fsrsStateOf(prev), g, elapsed)
  }
  const reps = prev?.reps ?? 0
  const lapses = prev?.lapses ?? 0
  const common = {
    ease: easeFromDifficulty(state.d),
    s: state.s,
    d: state.d,
  }
  if (g === 1) {
    // 不认识：本轮内马上再见（和以前一样），稳定性按“遗忘”公式下调
    return {
      ...common,
      interval: 0,
      dueAt: now,
      reps: 0,
      lapses: lapses + 1,
    }
  }
  const interval = Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(intervalFor(state.s))))
  return {
    ...common,
    interval,
    dueAt: now + interval * DAY,
    reps: g === 3
      ? reps + 1
      : reps,
    lapses,
  }
}
// Daily counters are partitioned by date, word and writer; initialization never writes zero.
export const useDailyGoal = () => useDailyStore('vocabulary')
export const useCheckin = createGlobalState(() => {
  const store = useRecordMap<boolean>('flashcard_checkin_v1')
  migrateCheckins(useAuth().currentUser.value)
  const years = useRecordMap<number[]>('checkin_years_v2')
  const dates = computed(() => {
    const all = new Set(
      Object.keys(store.state.value).filter(d => store.state.value[d]),
    )
    for (const [year, days] of Object.entries(years.state.value)) {
      for (const day of days) {
        const d = new Date(Number(year), 0, 1 + day)
        all.add(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`)
      }
    }
    return [...all]
  })
  function checkin() {
    store.set(todayStr(), true)
    migrateCheckins(useAuth().currentUser.value)
    years.reload()
  }
  const totalDays = computed(() => dates.value.length)
  const streak = computed(() => {
    let n = 0
    let offset = dates.value.includes(todayStr())
      ? 0
      : 1
    while (dates.value.includes(todayStr(offset++))) n++
    return n
  })
  const weekDots = computed(() =>
    [6, 5, 4, 3, 2, 1, 0].map(offset => ({
      label: offset
        ? todayStr(offset).split('-').slice(1).join('/')
        : '今天',
      checked: dates.value.includes(todayStr(offset)),
    })),
  )
  return {
    dates,
    totalDays,
    checkin,
    streak,
    weekDots,
    reload: store.reload,
  }
})
export const useWordSchedule = createGlobalState(() => {
  const store = useRecordMap<WordSchedule>('sr_vocabulary_v1')
  const keyOf = (id: string | number) => `vocab:${id}`
  const get = (id: string | number) => store.state.value[keyOf(id)]
  const set = (id: string | number, value: WordSchedule) =>
    store.set(keyOf(id), value)
  const remove = (id: string | number) => store.set(keyOf(id), undefined)
  const clear = () => store.clear()
  return {
    schedules: store.state,
    get,
    set,
    remove,
    clear,
    reload: store.reload,
  }
})
