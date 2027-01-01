// @unocss-include —— 图标类名写在这个 ts 文件里，让 UnoCSS 也扫描它
// 首页“今天学什么”清单：把背单词、错题复习、学新词、每日阅读、学习时长串成一张清单，
// 做完一项勾一项，并标出“下一步”。纯函数，数据由首页传进来。

export interface ChecklistInput {
  dueWords: number
  dueMistakes: number
  newWordsToday: number
  newWordGoal: number
  /** 最新一篇每日阅读的日期（YYYY-MM-DD）；还没有文章时为 '' */
  latestReading: string
  /** 本账号在本设备上做过题的最近一篇每日阅读日期 */
  readingDoneDate: string | null
  studySeconds: number
  studyGoalSeconds: number
}

export interface ChecklistItem {
  id: 'review' | 'mistakes' | 'new' | 'reading' | 'time'
  label: string
  detail: string
  done: boolean
  /** 点进去做这一项；学习时长没有单独入口 */
  to?: string
  icon: string
}

function minutes(seconds: number) {
  return Math.floor(Math.max(0, seconds) / 60)
}

export function buildDailyChecklist(input: ChecklistInput): ChecklistItem[] {
  const newLeft = Math.max(0, input.newWordGoal - input.newWordsToday)
  const readingDone = !!input.latestReading && input.readingDoneDate === input.latestReading
  return [
    {
      id: 'review',
      label: '复习到期的单词',
      detail: input.dueWords > 0
        ? `${input.dueWords} 个到期`
        : '没有到期的词',
      done: input.dueWords === 0,
      to: '/study/review',
      icon: 'i-ph-arrows-clockwise-duotone',
    },
    {
      id: 'mistakes',
      label: '复习错题',
      detail: input.dueMistakes > 0
        ? `${input.dueMistakes} 道今天到期`
        : '没有到期的错题',
      done: input.dueMistakes === 0,
      to: '/mistakes',
      icon: 'i-ph-clock-countdown-duotone',
    },
    {
      id: 'new',
      label: '学新词',
      detail: `今天 ${Math.min(input.newWordsToday, input.newWordGoal)} / ${input.newWordGoal}${newLeft > 0
        ? `，还差 ${newLeft} 个`
        : ''}`,
      done: newLeft === 0,
      to: '/study/learn',
      icon: 'i-ph-cards-duotone',
    },
    {
      id: 'reading',
      label: '每日阅读',
      detail: !input.latestReading
        ? '今天的文章还没发布'
        : readingDone
          ? '已做完题'
          : `读 ${input.latestReading} 的文章并做题`,
      done: readingDone,
      to: '/reading/daily',
      icon: 'i-ph-newspaper-duotone',
    },
    {
      id: 'time',
      label: '学习时长',
      detail: `${minutes(input.studySeconds)} / ${minutes(input.studyGoalSeconds)} 分钟`,
      done: input.studyGoalSeconds > 0 && input.studySeconds >= input.studyGoalSeconds,
      icon: 'i-ph-timer-duotone',
    },
  ]
}

/** 第一项没做完、并且能点进去的，就是“下一步” */
export function nextChecklistItem(items: ChecklistItem[]): ChecklistItem | undefined {
  return items.find(i => !i.done && i.to)
}
