import { afterEach, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { useSentencePlayback } from '../src/composables/useSentencePlayback'

// 假的 <audio>：记录 play/pause/静音，readyState 由测试控制
function fakeAudio(readyState: number) {
  const listeners: Record<string, Array<() => void>> = {}
  const el = {
    readyState,
    error: null,
    currentTime: 0,
    playbackRate: 1,
    muted: false,
    paused: true,
    playCalls: [] as Array<{ muted: boolean, time: number }>,
    play: vi.fn(() => {
      el.paused = false
      el.playCalls.push({ muted: el.muted, time: el.currentTime })
      return Promise.resolve()
    }),
    pause: vi.fn(() => {
      el.paused = true
    }),
    addEventListener: (type: string, fn: () => void) => {
      (listeners[type] ??= []).push(fn)
    },
    removeEventListener: (type: string, fn: () => void) => {
      listeners[type] = (listeners[type] ?? []).filter(f => f !== fn)
    },
    fire(type: string) {
      for (const fn of [
        ...(listeners[type] ?? []),
      ])
        fn()
    },
  }
  return el
}

function setup(el: ReturnType<typeof fakeAudio>, loop = false) {
  const speakingIndex = ref(-1)
  const playback = useSentencePlayback({
    sentences: computed(() => ['A one two three.', 'B four five six.']),
    sentenceEntries: computed(() => [
      { text: 'A one two three.' },
      { text: 'B four five six.' },
    ]),
    sentenceTiming: idx => ([
      [10, 12, 'ok'],
      [12, 15, 'weak'],
    ] as const)[idx] as any,
    timingsLoading: ref(false),
    audioEl: ref(null),
    playbackRate: ref(1),
    loopSentence: ref(loop),
    speakingIndex,
    mediaError: ref(''),
    ttsError: ref(''),
  })
  playback.sentenceAudioEl.value = el as unknown as HTMLAudioElement
  return { playback, speakingIndex }
}

afterEach(() => {
  vi.useRealTimers()
})

it('unlocks a not-yet-loaded sentence player inside the click, then plays unmuted from the sentence start', async () => {
  // iPhone Safari：隐藏的 audio 不自己加载，play() 必须在点击当下同步调用
  const el = fakeAudio(0)
  const { playback, speakingIndex } = setup(el)
  playback.playSentence(1)
  expect(el.play).toHaveBeenCalledTimes(1)
  expect(el.playCalls[0].muted).toBe(true)
  el.readyState = 1
  el.fire('loadedmetadata')
  await Promise.resolve()
  await Promise.resolve()
  expect(el.muted).toBe(false)
  expect(el.playCalls.at(-1)).toEqual({ muted: false, time: 12 })
  expect(speakingIndex.value).toBe(1)
})

it('does not mute or pre-play a player that is already loaded', async () => {
  const el = fakeAudio(4)
  const { playback } = setup(el)
  playback.playSentence(0)
  await Promise.resolve()
  expect(el.playCalls).toEqual([
    { muted: false, time: 10 },
  ])
})

it('replays the same sentence after a short pause when single-sentence loop is on', async () => {
  vi.useFakeTimers()
  const el = fakeAudio(4)
  const { playback, speakingIndex } = setup(el, true)
  playback.playSentence(0)
  await Promise.resolve()
  el.currentTime = 12
  playback.onSentenceTimeUpdate()
  expect(el.paused).toBe(true)
  expect(speakingIndex.value).toBe(0)
  vi.advanceTimersByTime(800)
  expect(el.playCalls.at(-1)).toEqual({ muted: false, time: 10 })
  playback.stopSentence()
  el.currentTime = 12
  vi.advanceTimersByTime(2000)
  expect(el.playCalls).toHaveLength(2)
  expect(speakingIndex.value).toBe(-1)
})

it('stops at the sentence end without loop', async () => {
  const el = fakeAudio(4)
  const { playback, speakingIndex } = setup(el)
  playback.playSentence(0)
  await Promise.resolve()
  el.currentTime = 12
  playback.onSentenceTimeUpdate()
  expect(el.paused).toBe(true)
  expect(speakingIndex.value).toBe(-1)
})
