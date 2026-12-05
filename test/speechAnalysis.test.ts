import { describe, expect, it } from 'vitest'
import {
  analyzeSpeaking,
  analyzeTranscript,
  extractAudioFeatures,
  ieltsRound,
  summarizeForAI,
} from '../src/utils/speechAnalysis'

const RATE = 16000

/** 合成录音：[类型, 秒数, 基频]；voice 段是带少量谐波的正弦，silence 段是极小噪声 */
function synth(parts: [('voice' | 'silence'), number, number?][]): Float32Array {
  const total = parts.reduce((a, p) => a + p[1], 0)
  const out = new Float32Array(Math.round(total * RATE))
  let i = 0
  let phase = 0
  for (const [kind, sec, hz = 150] of parts) {
    const n = Math.round(sec * RATE)
    for (let k = 0; k < n; k++, i++) {
      if (kind === 'voice') {
        // 段内音高线性上扬 hz → hz*1.3，制造语调起伏
        const f = hz * (1 + 0.3 * (k / n))
        phase += (2 * Math.PI * f) / RATE
        out[i] = 0.3 * Math.sin(phase) + 0.1 * Math.sin(2 * phase)
      }
      else {
        out[i] = (Math.random() - 0.5) * 0.002
      }
    }
  }
  return out
}

describe('extractAudioFeatures', () => {
  it('finds speech bounds, internal pauses and pitch movement', () => {
    const samples = synth([
      ['silence', 1],
      ['voice', 3, 140],
      ['silence', 0.6],
      ['voice', 3, 180],
      ['silence', 2],
      ['voice', 3, 120],
      ['silence', 1],
    ])
    const a = extractAudioFeatures(samples, RATE)
    expect(a.duration).toBeCloseTo(13.6, 1)
    expect(a.speechStart).toBeCloseTo(1, 1)
    expect(a.speechEnd).toBeCloseTo(12.6, 1)
    expect(a.pauses).toHaveLength(2)
    expect(a.pauses[0]).toBeCloseTo(0.6, 1)
    expect(a.pauses[1]).toBeCloseTo(2, 1)
    expect(a.voicedSeconds).toBeCloseTo(9, 0)
    expect(a.pitchSd).not.toBeNull()
    expect(a.pitchSd!).toBeGreaterThan(1.5)
  })
  it('ignores word-internal gaps and handles silence-only audio', () => {
    const a = extractAudioFeatures(synth([
      ['voice', 1],
      ['silence', 0.1],
      ['voice', 1],
    ]), RATE)
    expect(a.pauses).toHaveLength(0)
    const s = extractAudioFeatures(synth([
      ['silence', 2],
    ]), RATE)
    expect(s.voicedSeconds).toBe(0)
    expect(s.pitchSd).toBeNull()
  })
  it('reports a flat monotone voice as low pitch movement', () => {
    const out = new Float32Array(RATE * 4)
    for (let i = 0; i < out.length; i++) out[i] = 0.3 * Math.sin((2 * Math.PI * 150 * i) / RATE)
    const a = extractAudioFeatures(out, RATE)
    expect(a.pitchSd).not.toBeNull()
    expect(a.pitchSd!).toBeLessThan(0.5)
  })
})

describe('analyzeTranscript', () => {
  it('counts fillers and stuttered repeats but not legit doubles', () => {
    const t = analyzeTranscript('Um I I think, you know, the the city is uh nice. I think I think I had had enough')
    expect(t.fillers.find(f => f.word === 'um')?.count).toBe(1)
    expect(t.fillers.find(f => f.word === 'uh')?.count).toBe(1)
    expect(t.fillers.find(f => f.word === 'you know')?.count).toBe(1)
    expect(t.repetitions).toContain('i i')
    expect(t.repetitions).toContain('the the')
    expect(t.repetitions).toContain('i think i think')
    expect(t.repetitions).not.toContain('had had')
    // um / uh 不计入词数
    expect(t.words).toBe(18)
  })
})

const FLUENT = 'I grew up in a small coastal town in the south of China and what I love most about it is the seafood market near the harbour where fishermen sell their catch every morning and the atmosphere there is always lively and friendly so whenever I go back home I make a point of visiting it with my family'

describe('analyzeSpeaking', () => {
  it('gives a fluent, clear answer a high estimate', () => {
    const words = analyzeTranscript(FLUENT).words
    // 按 140 词/分钟设定说话时长
    const sec = (words / 140) * 60
    const audio = {
      duration: sec + 1,
      speechStart: 0.5,
      speechEnd: sec + 0.5,
      voicedSeconds: sec * 0.8,
      pauses: [0.4, 0.6, 0.5],
      pitchSd: 2.6,
    }
    const r = analyzeSpeaking(audio, FLUENT, [
      { text: FLUENT, confidence: 0.94 },
    ])
    expect(r.wpm).toBe(140)
    expect(r.fluency.band).toBe(8)
    expect(r.pronunciation.band).toBe(8)
    expect(r.longPauseCount).toBe(0)
  })
  it('penalises slow speech with long pauses and fillers', () => {
    const text = `um ${FLUENT} uh um`
    const audio = {
      duration: 61,
      speechStart: 0.5,
      speechEnd: 60.5,
      voicedSeconds: 30,
      pauses: [1.5, 2, 1.3, 4.5, 0.6],
      pitchSd: 1.1,
    }
    const r = analyzeSpeaking(audio, text, [
      { text, confidence: 0.78 },
    ])
    expect(r.wpm).toBeLessThan(70)
    expect(r.longPauseCount).toBe(4)
    expect(r.fluency.band).toBe(4)
    // 0.78 → 6.0，语调平再扣 0.5
    expect(r.pronunciation.band).toBe(5.5)
    expect(r.pronunciation.notes.join('')).toContain('语调起伏偏小')
    expect(summarizeForAI(r)).toContain('≥1.2 秒 4 次')
  })
  it('caps very short answers and flags unclear segments', () => {
    const r = analyzeSpeaking(
      {
        duration: 6,
        speechStart: 0.2,
        speechEnd: 5.2,
        voicedSeconds: 4,
        pauses: [],
        pitchSd: 2,
      },
      'I like reading books very much',
      [
        { text: 'I like reading', confidence: 0.95 },
        { text: 'books very much', confidence: 0.5 },
      ],
    )
    expect(r.tooShort).toBe(true)
    expect(r.fluency.band).toBeLessThanOrEqual(6)
    expect(r.unclearSegments).toEqual(['books very much'])
  })
  it('falls back to the recording length when the waveform has no voice but the transcript has words', () => {
    const silent = {
      duration: 30,
      speechStart: 0,
      speechEnd: 0,
      voicedSeconds: 0,
      pauses: [],
      pitchSd: null,
    }
    const r = analyzeSpeaking(silent, FLUENT, [], 30)
    expect(r.hasAudio).toBe(false)
    expect(r.speakingSeconds).toBe(30)
    expect(r.wpm).toBeGreaterThan(0)
  })
  it('works without audio and without confidence', () => {
    const r = analyzeSpeaking(null, FLUENT, [
      { text: FLUENT, confidence: null },
    ], 30)
    expect(r.hasAudio).toBe(false)
    expect(r.fluency.band).not.toBeNull()
    expect(r.pronunciation.band).toBeNull()
    expect(r.pronunciation.notes[0]).toContain('Chrome')
  })
})

it('rounds IELTS overall scores like the real test', () => {
  expect(ieltsRound(6.25)).toBe(6.5)
  expect(ieltsRound(6.75)).toBe(7)
  expect(ieltsRound(6.125)).toBe(6)
  expect(ieltsRound(6.625)).toBe(6.5)
})
