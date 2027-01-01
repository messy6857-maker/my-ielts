// 口语录音本机分析：不需要 AI 密钥，录音不离开浏览器。
// 从录音波形算出说话时长、停顿、语调起伏，从语音转写算语速、填充词、重复，
// 再按雅思口语标准的思路估出“流利度”和“发音”两项分数。
// 这是规则估分，只能作练习参考：发音只能用“识别器有多确定听懂了你”和“语调有没有起伏”来近似。

/** 语音识别的一段最终结果；confidence 为识别器给的 0~1 置信度，拿不到时为 null */
export interface TranscriptSegment {
  text: string
  confidence: number | null
}

export interface AudioFeatures {
  /** 录音总长（秒） */
  duration: number
  /** 第一次 / 最后一次出声的时间（秒） */
  speechStart: number
  speechEnd: number
  /** 出声的总时长（秒，不含停顿） */
  voicedSeconds: number
  /** 说话过程中的静音段时长（秒，≥0.25s），不含开头和结尾 */
  pauses: number[]
  /** 音高起伏：以半音计的标准差；有声帧太少时为 null */
  pitchSd: number | null
}

const FRAME_SEC = 0.02

function percentile(sorted: number[], p: number): number {
  if (!sorted.length)
    return 0
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))
  return sorted[i]
}

/** 把出声/静音的帧序列里过短的段落抹平（爆破音间隙、零星噪声） */
function smooth(voiced: boolean[], value: boolean, maxFrames: number) {
  let i = 0
  while (i < voiced.length) {
    if (voiced[i] !== value) {
      i++
      continue
    }
    let j = i
    while (j < voiced.length && voiced[j] === value) j++
    // 只处理两侧都被另一种状态包住的短段
    if (i > 0 && j < voiced.length && j - i <= maxFrames) {
      for (let k = i; k < j; k++) voiced[k] = !value
    }
    i = j
  }
}

/** 自相关法估一帧的基频（Hz），不像人声时返回 0 */
function framePitch(samples: Float32Array, start: number, size: number, sampleRate: number): number {
  const minLag = Math.floor(sampleRate / 400)
  const maxLag = Math.ceil(sampleRate / 75)
  if (start + size + maxLag > samples.length)
    return 0
  let energy = 0
  for (let i = 0; i < size; i++) energy += samples[start + i] * samples[start + i]
  if (energy <= 1e-8)
    return 0
  let bestLag = 0
  let best = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0
    let e2 = 0
    for (let i = 0; i < size; i++) {
      const b = samples[start + i + lag]
      sum += samples[start + i] * b
      e2 += b * b
    }
    const r = sum / Math.sqrt(energy * e2 + 1e-12)
    if (r > best) {
      best = r
      bestLag = lag
    }
  }
  return best >= 0.6 && bestLag
    ? sampleRate / bestLag
    : 0
}

/** 从单声道采样里提取停顿、出声时长、音高起伏 */
export function extractAudioFeatures(samples: Float32Array, sampleRate: number): AudioFeatures {
  const duration = samples.length / sampleRate
  const hop = Math.max(1, Math.round(sampleRate * FRAME_SEC))
  const frames = Math.floor(samples.length / hop)
  const rms: number[] = []
  for (let f = 0; f < frames; f++) {
    let s = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) s += samples[i] * samples[i]
    rms.push(Math.sqrt(s / hop))
  }
  const sorted = [...rms].sort((a, b) => a - b)
  const floor = percentile(sorted, 0.1)
  const peak = percentile(sorted, 0.95)
  // 阈值介于底噪与说话音量之间；全程不停嘴（底噪≈说话音量）时不超过峰值的 1/4
  const threshold = Math.max(0.004, Math.min(peak * 0.25, Math.max(floor * 2.5, floor + (peak - floor) * 0.12)))
  const voiced = rms.map(v => v > threshold)
  // 短于 0.16s 的静音视为词内间隙；短于 0.06s 的“出声”视为噪声
  smooth(voiced, false, Math.round(0.16 / FRAME_SEC))
  smooth(voiced, true, Math.round(0.06 / FRAME_SEC))

  const first = voiced.indexOf(true)
  const last = voiced.lastIndexOf(true)
  if (first < 0) {
    return {
      duration,
      speechStart: 0,
      speechEnd: 0,
      voicedSeconds: 0,
      pauses: [],
      pitchSd: null,
    }
  }
  const pauses: number[] = []
  let voicedFrames = 0
  let run = 0
  for (let f = first; f <= last; f++) {
    if (voiced[f]) {
      voicedFrames++
      if (run) {
        const sec = run * FRAME_SEC
        if (sec >= 0.25)
          pauses.push(Math.round(sec * 100) / 100)
        run = 0
      }
    }
    else {
      run++
    }
  }

  // 音高：只在出声帧里每 40ms 取一帧，先降采样到约 8kHz 控制计算量
  const factor = Math.max(1, Math.floor(sampleRate / 8000))
  const dsRate = sampleRate / factor
  const ds = new Float32Array(Math.floor(samples.length / factor))
  for (let i = 0; i < ds.length; i++) {
    let s = 0
    for (let k = 0; k < factor; k++) s += samples[i * factor + k]
    ds[i] = s / factor
  }
  const win = Math.round(dsRate * 0.04)
  const pitches: number[] = []
  for (let f = first; f <= last; f += 2) {
    if (!voiced[f])
      continue
    const hz = framePitch(ds, Math.floor((f * hop) / factor), win, dsRate)
    if (hz)
      pitches.push(hz)
  }
  let pitchSd: number | null = null
  if (pitches.length >= 20) {
    const median = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)]
    // 换成半音，丢掉八度误判（偏离中位数超过 12 个半音）
    const st = pitches.map(p => 12 * Math.log2(p / median)).filter(v => Math.abs(v) <= 12)
    if (st.length >= 20) {
      const mean = st.reduce((a, b) => a + b, 0) / st.length
      pitchSd = Math.sqrt(st.reduce((a, b) => a + (b - mean) ** 2, 0) / st.length)
      pitchSd = Math.round(pitchSd * 10) / 10
    }
  }

  return {
    duration,
    speechStart: first * FRAME_SEC,
    speechEnd: (last + 1) * FRAME_SEC,
    voicedSeconds: voicedFrames * FRAME_SEC,
    pauses,
    pitchSd,
  }
}

// —— 转写文本 ——

const FILLER_WORDS = /^(?:um+|uhm*|uh+|erm*|er+|ah+|hm{2,}|m{2,})$/
const FILLER_PHRASES = ['you know', 'i mean']
/** 合法的连续重复（had had / that that），不算卡壳 */
const LEGIT_DOUBLES = new Set([
  'had',
  'that',
  'very',
  'so',
  'bye',
  'no',
])

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

export interface TranscriptMetrics {
  words: number
  fillers: { word: string, count: number }[]
  fillerCount: number
  repetitions: string[]
}

export function analyzeTranscript(text: string): TranscriptMetrics {
  const tokens = tokenize(text)
  const counts = new Map<string, number>()
  for (const t of tokens) {
    if (FILLER_WORDS.test(t)) {
      const key = t.replace(/(.)\1+$/, '$1')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const joined = ` ${tokens.join(' ')} `
  for (const phrase of FILLER_PHRASES) {
    const n = joined.split(` ${phrase} `).length - 1
    if (n)
      counts.set(phrase, n)
  }
  const repetitions: string[] = []
  for (let i = 1; i < tokens.length; i++) {
    const w = tokens[i]
    if (w === tokens[i - 1] && !LEGIT_DOUBLES.has(w) && !FILLER_WORDS.test(w))
      repetitions.push(`${w} ${w}`)
    // 两词短语连说两遍：I think I think
    if (i >= 3 && w === tokens[i - 2] && tokens[i - 1] === tokens[i - 3] && w !== tokens[i - 1])
      repetitions.push(`${tokens[i - 3]} ${w} ${tokens[i - 3]} ${w}`)
  }
  const fillers = [
    ...counts.entries(),
  ]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
  const fillerCount = fillers.reduce((a, f) => a + f.count, 0)
  return {
    words: tokens.filter(t => !FILLER_WORDS.test(t)).length,
    fillers,
    fillerCount,
    repetitions,
  }
}

// —— 估分 ——

export interface CriterionEstimate {
  /** 0.5 步进的估分；数据不足时为 null */
  band: number | null
  /** 给分依据与建议（中文） */
  notes: string[]
}

export interface SpeakingAnalysis {
  /** 有效说话时长（第一次出声到最后一次出声，秒） */
  speakingSeconds: number
  words: number
  /** 每分钟词数 */
  wpm: number
  /** 是否拿到了录音波形（拿不到时停顿、语调指标为空） */
  hasAudio: boolean
  pauseCount: number
  longPauseCount: number
  longestPause: number
  fillers: { word: string, count: number }[]
  fillerCount: number
  repetitions: string[]
  /** 识别置信度均值（按词数加权）；浏览器不给时为 null */
  confidence: number | null
  /** 识别器不太确定的片段，可能是发音不清的地方 */
  unclearSegments: string[]
  pitchSd: number | null
  tooShort: boolean
  fluency: CriterionEstimate
  pronunciation: CriterionEstimate
}

/** 0.5 步进、并限制在区间内 */
function band(x: number, min = 4, max = 8.5): number {
  return Math.min(max, Math.max(min, Math.round(x * 2) / 2))
}

/** 雅思总分取整：均值 .25 进到 .5，.75 进到下一个整数 */
export function ieltsRound(x: number): number {
  return Math.floor(x * 2 + 0.5) / 2
}

export const LONG_PAUSE_SEC = 1.2
export const PAUSE_SEC = 0.5
export const UNCLEAR_CONFIDENCE = 0.7

export function rateBand(wpm: number): number {
  if (wpm >= 130)
    return 8
  if (wpm >= 115)
    return 7.5
  if (wpm >= 100)
    return 7
  if (wpm >= 90)
    return 6.5
  if (wpm >= 80)
    return 6
  if (wpm >= 70)
    return 5.5
  if (wpm >= 60)
    return 5
  if (wpm >= 45)
    return 4.5
  return 4
}

export function confidenceBand(c: number): number {
  if (c >= 0.92)
    return 8
  if (c >= 0.88)
    return 7.5
  if (c >= 0.84)
    return 7
  if (c >= 0.8)
    return 6.5
  if (c >= 0.75)
    return 6
  if (c >= 0.68)
    return 5.5
  if (c >= 0.6)
    return 5
  return 4.5
}

/**
 * 综合录音特征与转写估出流利度、发音。
 * audio 解码失败时传 null，只用转写和 fallbackSeconds（录音时长）估流利度。
 */
export function analyzeSpeaking(
  audio: AudioFeatures | null,
  transcript: string,
  segments: TranscriptSegment[],
  fallbackSeconds = 0,
): SpeakingAnalysis {
  const t = analyzeTranscript(transcript)
  // 识别出了话，波形里却几乎找不到人声（麦克风音量太小、解码异常）：波形不可信，退回只用录音时长
  if (audio && t.words > 0 && audio.voicedSeconds < Math.min(2, fallbackSeconds / 4 || 2))
    audio = null
  const speakingSeconds = audio
    ? Math.max(0, audio.speechEnd - audio.speechStart)
    : fallbackSeconds
  const minutes = speakingSeconds / 60
  const wpm = minutes > 0
    ? Math.round(t.words / minutes)
    : 0
  const pauses = audio?.pauses ?? []
  const pauseCount = pauses.filter(p => p >= PAUSE_SEC).length
  const longPauses = pauses.filter(p => p >= LONG_PAUSE_SEC)
  const longestPause = pauses.length
    ? Math.max(...pauses)
    : 0
  const tooShort = t.words < 25 || speakingSeconds < 15

  // 置信度：只算浏览器真正给了数（>0）的片段，按词数加权
  let confWords = 0
  let confSum = 0
  const unclearSegments: string[] = []
  for (const s of segments) {
    const n = tokenize(s.text).length
    if (!n || s.confidence == null || !(s.confidence > 0))
      continue
    confWords += n
    confSum += s.confidence * n
    if (s.confidence < UNCLEAR_CONFIDENCE)
      unclearSegments.push(s.text.trim())
  }
  const confidence = confWords >= 10
    ? Math.round((confSum / confWords) * 100) / 100
    : null

  // —— 流利度 ——
  const fNotes: string[] = []
  let fluency: number | null = null
  if (t.words > 0 && speakingSeconds > 0) {
    let f = rateBand(wpm)
    if (wpm > 200)
      fNotes.push(`语速 ${wpm} 词/分钟，非常快。快不扣流利度，但容易吞音，注意每个词说清楚。`)
    else if (wpm >= 115)
      fNotes.push(`语速 ${wpm} 词/分钟，接近自然交谈节奏。`)
    else if (wpm >= 90)
      fNotes.push(`语速 ${wpm} 词/分钟，基本流畅，再连贯一点可以冲 7 分以上（7 分以上一般在 115 词/分钟左右）。`)
    else
      fNotes.push(`语速 ${wpm} 词/分钟，偏慢。先用熟悉的话题练“不停下来说完 30 秒”，别边想边逐词说。`)

    if (audio) {
      const perMin = minutes > 0
        ? longPauses.length / minutes
        : 0
      if (perMin > 3.5)
        f -= 1.5
      else if (perMin > 2)
        f -= 1
      else if (perMin > 1)
        f -= 0.5
      if (longestPause >= 4)
        f -= 0.5
      if (longPauses.length) {
        fNotes.push(`有 ${longPauses.length} 次超过 ${LONG_PAUSE_SEC} 秒的停顿（最长 ${longestPause.toFixed(1)} 秒）。卡住时用 “Let me think…”、“What I mean is…” 这类过渡语接上，比沉默好。`)
      }
      else {
        fNotes.push('没有明显的长停顿 👍')
      }
    }

    const fillerPer100 = t.words
      ? (t.fillerCount / t.words) * 100
      : 0
    if (fillerPer100 > 6)
      f -= 1
    else if (fillerPer100 > 3)
      f -= 0.5
    if (t.fillerCount) {
      fNotes.push(`识别到填充词 ${t.fillers.map(x => `“${x.word}”×${x.count}`).join('、')}。偶尔用没关系，用多了会显得犹豫。`)
    }

    const repPer100 = t.words
      ? (t.repetitions.length / t.words) * 100
      : 0
    if (repPer100 > 2)
      f -= 0.5
    if (t.repetitions.length)
      fNotes.push(`有 ${t.repetitions.length} 处重复（如 “${t.repetitions[0]}”），说明在边说边找词。`)

    if (tooShort) {
      f = Math.min(f, 6)
      fNotes.push('回答太短，流利度很难判断。Part 1 每题尽量说 2~4 句，Part 2 说满 1 分半以上。')
    }
    fluency = band(f)
  }
  else {
    fNotes.push('没有识别出文字，算不出语速，所以流利度没有估分。')
  }

  // —— 发音 ——
  const pNotes: string[] = []
  let pronunciation: number | null = null
  if (confidence != null) {
    let p = confidenceBand(confidence)
    pNotes.push(`语音识别对你的英语平均有 ${Math.round(confidence * 100)}% 的把握（越高说明越容易被听懂）。`)
    if (audio?.pitchSd != null) {
      if (audio.pitchSd < 1.5) {
        p -= 0.5
        pNotes.push(`语调起伏偏小（${audio.pitchSd} 个半音），听起来有点平。试着把每句的重点词读重、读高一点，句末根据意思升降调。`)
      }
      else {
        pNotes.push(`语调有起伏（${audio.pitchSd} 个半音），不算平。`)
      }
    }
    if (unclearSegments.length)
      pNotes.push(`下面 ${unclearSegments.length} 处识别不太确定，回放听听是不是这几处读得含糊或吞音。`)
    if (tooShort)
      p = Math.min(p, 6)
    pronunciation = band(p, 4, 8)
  }
  else {
    pNotes.push(!t.words
      ? '没有识别出文字，发音没有估分。可以先回放录音确认声音清楚，再用电脑版 Edge 重录一次。'
      : confWords > 0
        ? '识别出的词太少，发音没有估分，多说几句再试。'
        : '当前浏览器没有提供识别置信度，发音无法估分。用电脑版 Chrome 或 Edge 录音可以看到发音估分。')
    if (audio?.pitchSd != null) {
      pNotes.push(audio.pitchSd < 1.5
        ? `语调起伏偏小（${audio.pitchSd} 个半音），听起来有点平。`
        : `语调有起伏（${audio.pitchSd} 个半音），不算平。`)
    }
  }

  return {
    speakingSeconds: Math.round(speakingSeconds * 10) / 10,
    words: t.words,
    wpm,
    hasAudio: !!audio,
    pauseCount,
    longPauseCount: longPauses.length,
    longestPause,
    fillers: t.fillers,
    fillerCount: t.fillerCount,
    repetitions: t.repetitions,
    confidence,
    unclearSegments,
    pitchSd: audio?.pitchSd ?? null,
    tooShort,
    fluency: { band: fluency, notes: fNotes },
    pronunciation: { band: pronunciation, notes: pNotes },
  }
}

/** 给 AI 评分用的实测数据摘要（中文，一段话），让 AI 按真实停顿和语速判流利度 */
export function summarizeForAI(a: SpeakingAnalysis): string {
  const lines = [
    `有效说话时长 ${a.speakingSeconds} 秒，${a.words} 词，语速 ${a.wpm} 词/分钟`,
  ]
  if (a.hasAudio)
    lines.push(`停顿：≥${PAUSE_SEC} 秒 ${a.pauseCount} 次，≥${LONG_PAUSE_SEC} 秒 ${a.longPauseCount} 次，最长 ${a.longestPause.toFixed(1)} 秒`)
  lines.push(`转写中的填充词 ${a.fillerCount} 个，连续重复 ${a.repetitions.length} 处`)
  return lines.join('；')
}

/** 浏览器里解码录音（降到 16kHz 单声道）再提取特征；不支持或失败时返回 null */
export async function analyzeRecordingBlob(blob: Blob): Promise<AudioFeatures | null> {
  const Ctx = (globalThis as any).OfflineAudioContext || (globalThis as any).webkitOfflineAudioContext
  if (!Ctx || !blob.size)
    return null
  try {
    const buf = await blob.arrayBuffer()
    const ctx = new Ctx(1, 1, 16000)
    const audio: AudioBuffer = await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(buf, resolve, reject)
      p?.then?.(resolve, reject)
    })
    return extractAudioFeatures(audio.getChannelData(0), audio.sampleRate)
  }
  catch {
    return null
  }
}
