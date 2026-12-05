// FSRS-5 记忆模型（Free Spaced Repetition Scheduler），用官方默认参数。
// 每个词记两个量：稳定性 S（天，记忆保持率降到 90% 要多少天）和难度 D（1~10）。
// 每次自评后按“距上次复习过了多久、当时大概还记得几成”更新 S 和 D，
// 下次复习安排在保持率降到 90% 的那天。
// 参考：https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm

/** FSRS-5 默认参数 w0..w18 */
export const FSRS_W = [
  0.40255,
  1.18385,
  3.173,
  15.69105,
  7.1949,
  0.5345,
  1.4604,
  0.0046,
  1.54575,
  0.1192,
  1.01925,
  1.9395,
  0.11,
  0.29605,
  2.2698,
  0.2315,
  2.9898,
  0.51655,
  0.6621,
] as const
const W = FSRS_W
const DECAY = -0.5
const FACTOR = 19 / 81
/** 目标保持率：到期时大约还记得 90% */
export const DESIRED_RETENTION = 0.9
export const MAX_INTERVAL_DAYS = 3650

/** 1 = 忘了（不认识），2 = 吃力（模糊），3 = 记得（认识）；本站没有“太简单” */
export type FsrsRating = 1 | 2 | 3

export interface FsrsState {
  /** 稳定性（天） */
  s: number
  /** 难度 1~10 */
  d: number
}

const clampD = (d: number) => Math.min(10, Math.max(1, d))

/** 过了 t 天、稳定性为 s 时还记得的概率 */
export function retrievability(t: number, s: number): number {
  return (1 + FACTOR * Math.max(0, t) / s) ** DECAY
}

/** 保持率降到目标值所需天数 */
export function intervalFor(s: number, retention = DESIRED_RETENTION): number {
  return s / FACTOR * (retention ** (1 / DECAY) - 1)
}

function initDifficulty(g: number) {
  return W[4] - Math.exp(W[5] * (g - 1)) + 1
}

export function initState(g: FsrsRating): FsrsState {
  return {
    s: W[g - 1],
    d: clampD(initDifficulty(g)),
  }
}

function nextDifficulty(d: number, g: FsrsRating) {
  const delta = -W[6] * (g - 3)
  const damped = d + delta * (10 - d) / 9
  // 向“太简单”的初始难度做一点均值回归，免得难度只升不降
  return clampD(W[7] * initDifficulty(4) + (1 - W[7]) * damped)
}

/**
 * 一次复习后的新状态。elapsedDays：距上次复习的天数（不足 1 天按当天重复复习处理）。
 */
export function nextState(prev: FsrsState, g: FsrsRating, elapsedDays: number): FsrsState {
  const { s, d } = prev
  let nextS: number
  if (elapsedDays < 1) {
    // 当天重复：只按评分小幅调整稳定性
    nextS = s * Math.exp(W[17] * (g - 3 + W[18]))
  }
  else {
    const r = retrievability(elapsedDays, s)
    if (g === 1) {
      const forget = W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r))
      nextS = Math.min(forget, s)
    }
    else {
      const hardPenalty = g === 2
        ? W[15]
        : 1
      nextS = s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * hardPenalty)
    }
  }
  return {
    s: Math.max(0.01, nextS),
    d: nextDifficulty(d, g),
  }
}
