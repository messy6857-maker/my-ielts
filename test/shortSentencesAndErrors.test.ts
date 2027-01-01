import { describe, expect, it } from 'vitest'
import { aiUpstreamErrorMessage, isValidEssayGrade, isValidSpeakingGrade, numericScores } from '../src/composables/useAISettings'
import { speechErrorMessage } from '../src/composables/useRecorder'
import { MIN_SENTENCE_SECONDS, sentencePlayRange } from '../src/composables/useSentencePlayback'
import { analyzeSpeaking } from '../src/utils/speechAnalysis'

type Timing = [number | null, number | null, 'ok' | 'weak' | 'tts' | 'skip']
const files = import.meta.glob('../src/pages/listening/timings/cam*.json', {
  eager: true,
  import: 'default',
}) as Record<string, Record<string, Timing[]>>

describe('short sentence playback', () => {
  it('plays long enough to hear for every original-audio sentence', () => {
    const tooShort: string[] = []
    for (const [file, parts] of Object.entries(files)) {
      for (const [part, arr] of Object.entries(parts)) {
        arr.forEach((t, i) => {
          if (t[2] !== 'ok' && t[2] !== 'weak')
            return
          const r = sentencePlayRange(t, arr[i + 1])
          if (r.end - r.start < MIN_SENTENCE_SECONDS)
            tooShort.push(`${file} ${part} #${i}`)
        })
      }
    }
    expect(tooShort).toEqual([])
  })

  it('keeps normal sentences as they are and never runs into a sentence without audio', () => {
    expect(sentencePlayRange([1, 2, 'ok'], [2, 4, 'ok'])).toEqual({ start: 1, end: 2 })
    expect(sentencePlayRange([1, 1.2, 'ok'], [1.2, 4, 'ok'])).toEqual({ start: 1, end: 4 })
    expect(sentencePlayRange([1, 1.2, 'ok'], [null, null, 'tts'])).toEqual({ start: 1, end: 1.2 })
    expect(sentencePlayRange([1, 1.2, 'ok'], undefined)).toEqual({ start: 1, end: 1.2 })
  })
})

describe('ai grading replies', () => {
  const essay = (score: unknown) => ({
    scores: {
      ta: score,
      cc: score,
      lr: score,
      gra: score,
      overall: score,
    },
    comments: { ta: '', cc: '', lr: '', gra: '' },
    corrections: [],
    suggestion: 'x',
  })
  it('accepts scores written as strings, still rejects anything else', () => {
    expect(isValidEssayGrade(numericScores(essay('6.5')), 'task1')).toBe(true)
    expect(isValidEssayGrade(numericScores(essay('6.5/9')), 'task1')).toBe(false)
    expect(isValidEssayGrade(numericScores(essay('')), 'task1')).toBe(false)
    expect(isValidSpeakingGrade(numericScores({
      scores: {
        fluency: '6',
        lexical: '6.5',
        grammar: '6',
        overall: '6.0',
      },
      comments: { fluency: '', lexical: '', grammar: '' },
      suggestion: 'x',
    }))).toBe(true)
    expect(numericScores(null)).toBeNull()
  })
  it('explains provider errors in words', () => {
    expect(aiUpstreamErrorMessage(401)).toContain('API Key 无效')
    expect(aiUpstreamErrorMessage(402)).toContain('余额不足')
    expect(aiUpstreamErrorMessage(429)).toContain('频繁')
    expect(aiUpstreamErrorMessage(503)).toContain('过几分钟')
  })
})

describe('speech recognition failures', () => {
  it('says what to do instead of showing the error code', () => {
    expect(speechErrorMessage('network')).toContain('Edge')
    expect(speechErrorMessage('not-allowed')).toContain('允许麦克风')
    expect(speechErrorMessage(undefined)).toContain('录音不受影响')
  })
  it('does not blame the browser when nothing was recognised', () => {
    const a = analyzeSpeaking(null, '', [], 20)
    expect(a.pronunciation.notes.join()).toContain('没有识别出文字')
    expect(a.pronunciation.band).toBeNull()
    expect(a.fluency.band).toBeNull()
  })
})
