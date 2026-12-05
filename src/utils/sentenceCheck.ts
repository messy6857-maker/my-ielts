import { splitSentences } from './text'

// 写作逐句检查（不需要 AI 密钥）：按规则逐句找常见问题，给出修改提示。
// 只做“比较有把握”的检查，宁可漏报也少误报；它不是评分，语法和论证仍需对照范文或 AI 批改。

export type IssueType
  = | 'long'
    | 'fragment'
    | 'contraction'
    | 'informal'
    | 'starter'
    | 'splice'
    | 'agreement'
    | 'article'
    | 'repeat'
    | 'capital'
    | 'first-person'

export interface SentenceIssue {
  type: IssueType
  /** 简短标签，如“句子太长” */
  label: string
  /** 修改提示 */
  tip: string
  /** 句中出问题的原文片段（有的话） */
  match?: string
}

export interface CheckedSentence {
  text: string
  /** 全文第几句，从 1 开始 */
  index: number
  issues: SentenceIssue[]
}

export interface SentenceCheckResult {
  paragraphs: CheckedSentence[][]
  /** 有问题的句子数 */
  flagged: number
  total: number
  /** 各类问题出现次数 */
  counts: Partial<Record<IssueType, number>>
}

export const ISSUE_LABEL: Record<IssueType, string> = {
  'long': '句子太长',
  'fragment': '可能不完整',
  'contraction': '缩写',
  'informal': '口语化用词',
  'starter': '句首连词',
  'splice': '逗号连句',
  'agreement': '主谓一致',
  'article': '冠词 a/an',
  'repeat': '重复用词',
  'capital': '句首大写',
  'first-person': '小作文用了“我”',
}

const LONG_WORDS = 35

const CONTRACTIONS: Record<string, string> = {
  'don\'t': 'do not',
  'doesn\'t': 'does not',
  'didn\'t': 'did not',
  'can\'t': 'cannot',
  'won\'t': 'will not',
  'isn\'t': 'is not',
  'aren\'t': 'are not',
  'wasn\'t': 'was not',
  'weren\'t': 'were not',
  'haven\'t': 'have not',
  'hasn\'t': 'has not',
  'shouldn\'t': 'should not',
  'wouldn\'t': 'would not',
  'couldn\'t': 'could not',
  'it\'s': 'it is',
  'that\'s': 'that is',
  'there\'s': 'there is',
  'i\'m': 'I am',
  'they\'re': 'they are',
  'we\'re': 'we are',
  'you\'re': 'you are',
  'let\'s': 'let us',
}

const INFORMAL: Array<[RegExp, string]> = [
  [/\ba lot of\b/i, 'a great deal of / many / much'],
  [/\blots of\b/i, 'many / a large number of'],
  [/\bkids\b/i, 'children'],
  [/\bstuff\b/i, '具体名词（如 items, materials）'],
  [/\bgonna\b/i, 'going to'],
  [/\bwanna\b/i, 'want to'],
  [/\bok(?:ay)?\b/i, 'acceptable / satisfactory'],
  [/\bpretty (?:good|bad|much|big)\b/i, 'fairly / rather / considerably'],
  [/\bnowadays,? more and more\b/i, 'an increasing number of'],
  [/\bget (?:better|worse|bigger|smaller)\b/i, 'improve / deteriorate / increase / decrease'],
  [/\b(?:really|super) (?:good|bad|important|big)\b/i, '换更准确的形容词（如 crucial, significant）'],
]

const STOP = new Set('the,a,an,and,or,but,of,to,in,on,at,for,with,by,from,as,is,are,was,were,be,been,being,this,that,these,those,it,its,they,their,them,he,she,his,her,we,our,you,your,i,my,me,not,no,so,than,then,which,who,whom,whose,what,when,where,while,there,here,have,has,had,do,does,did,can,could,will,would,should,may,might,must,also,more,most,such,some,many,much,other,into,about,over,between,both,each,very,only'.split(','))

/** a/an 的例外：发音以元音开头的辅音字母词、以辅音开头的元音字母词 */
const AN_BEFORE_CONSONANT_LETTER = /^(?:hour|honest|honou?r|heir)/i
const A_BEFORE_VOWEL_LETTER = /^(?:uni|use|usu|uti|eu|one|once|ewe|ur[ao])/i

const AUX_BEFORE = /\b(?:does|did|do|will|would|can|could|should|may|might|must|shall|to)\s+$/i

function words(s: string): string[] {
  return s.match(/[a-z]+(?:'[a-z]+)?/gi) ?? []
}

function checkSentence(text: string, task: 'task1' | 'task2'): SentenceIssue[] {
  const issues: SentenceIssue[] = []
  const ws = words(text)

  if (ws.length > LONG_WORDS)
    issues.push({ type: 'long', label: ISSUE_LABEL.long, tip: `这句有 ${ws.length} 个词，考官不容易读顺；可以在 and / which 处拆成两句。` })

  const firstWord = ws[0]?.toLowerCase() ?? ''
  if (/^(?:because|although|though|whereas|which|since|if|when|while)$/.test(firstWord) && !text.includes(',')) {
    issues.push({
      type: 'fragment',
      label: ISSUE_LABEL.fragment,
      tip: `以 ${ws[0]} 开头的从句后面要接主句（用逗号隔开），否则是不完整的句子。`,
      match: ws[0],
    })
  }
  else if (ws.length > 0 && ws.length < 4 && !/[?!]$/.test(text.trim())) {
    issues.push({ type: 'fragment', label: ISSUE_LABEL.fragment, tip: '这句太短，可能缺主语或谓语；和前后句合并试试。' })
  }

  const firstChar = text.trim().replace(/^["'“‘(]+/, '')[0] ?? ''
  if (/[a-z]/.test(firstChar)) {
    issues.push({
      type: 'capital',
      label: ISSUE_LABEL.capital,
      tip: '句子第一个字母要大写。',
      match: ws[0],
    })
  }

  for (const w of ws) {
    const full = CONTRACTIONS[w.toLowerCase().replace('’', '\'')]
    if (full) {
      issues.push({
        type: 'contraction',
        label: ISSUE_LABEL.contraction,
        tip: `学术写作不用缩写：${w} → ${full}`,
        match: w,
      })
      break
    }
  }

  // 一句里的口语词合并成一条提示
  const informal = INFORMAL
    .map(([re, better]) => [text.match(re)?.[0], better] as const)
    .filter((x): x is readonly [string, string] => !!x[0])
  if (informal.length) {
    issues.push({
      type: 'informal',
      label: ISSUE_LABEL.informal,
      tip: `偏口语，可以换掉：${informal.map(([w, better]) => `“${w}” → ${better}`).join('；')}`,
      match: informal[0][0],
    })
  }

  if (/^(?:and|but|so)$/.test(firstWord)) {
    const better = firstWord === 'and'
      ? 'Moreover / In addition'
      : firstWord === 'but'
        ? 'However'
        : 'Therefore / As a result'
    issues.push({
      type: 'starter',
      label: ISSUE_LABEL.starter,
      tip: `书面语句首少用 ${ws[0]}，可以换成 ${better}，或并入上一句。`,
      match: ws[0],
    })
  }

  // 逗号连句：", it is" 这类“逗号 + 主语 + 谓语”且前面没有连接词
  const splice = text.match(/,\s+(it|this|they|he|she|we|i|there)\s+(is|are|was|were|has|have|had|can|will|would|should|does|do|did)\b/i)
  if (splice) {
    const before = text.slice(0, splice.index).toLowerCase()
    const hasJoiner = /\b(?:if|when|while|because|although|though|since|as|unless|whereas|after|before|once|which|that|where|who)\b/.test(before)
    // 逗号前也得像一个完整句（有助动词/系动词），免得把 "In 2010, it was ..." 这种状语开头误判
    const beforeIsClause = /\b(?:is|are|was|were|has|have|had|can|will|would|should|may|might|must|does|do|did)\b/.test(before)
    if (!hasJoiner && beforeIsClause && words(before).length >= 3) {
      issues.push({
        type: 'splice',
        label: ISSUE_LABEL.splice,
        tip: '逗号前后都是完整的句子，要用句号、分号，或加 and / but / because 这类连接词。',
        match: splice[0].replace(/^,\s*/, ''),
      })
    }
  }

  // 主谓一致：只查几种高把握的搭配
  const agreements: Array<[RegExp, string]> = [
    [/\b(people|children|they|we|these|those|students|governments|countries)\s+(is|was|has|does)\b/i, '复数主语'],
    [/\b(he|she|it|this)\s+(are|were|have|do|don't)\b/i, '单数主语'],
  ]
  for (const [re, what] of agreements) {
    const m = text.match(re)
    if (m && !AUX_BEFORE.test(text.slice(0, m.index))) {
      issues.push({
        type: 'agreement',
        label: ISSUE_LABEL.agreement,
        tip: `${what}“${m[1]}”和动词“${m[2]}”不一致，检查动词单复数。`,
        match: m[0],
      })
      break
    }
  }

  // a / an
  const art = [
    ...text.matchAll(/\b(a|an)\s+([a-z]+)/gi),
  ]
  for (const m of art) {
    const [whole, a, next] = m
    const vowel = /^[aeiou]/i.test(next)
    const wantAn = (vowel && !A_BEFORE_VOWEL_LETTER.test(next)) || AN_BEFORE_CONSONANT_LETTER.test(next)
    if (a.toLowerCase() === 'a' && wantAn) {
      issues.push({
        type: 'article',
        label: ISSUE_LABEL.article,
        tip: `元音音素前用 an：${whole} → an ${next}`,
        match: whole,
      })
      break
    }
    if (a.toLowerCase() === 'an' && !wantAn && !/^[aeiou]/i.test(next)) {
      issues.push({
        type: 'article',
        label: ISSUE_LABEL.article,
        tip: `辅音音素前用 a：${whole} → a ${next}`,
        match: whole,
      })
      break
    }
  }

  // 同一句里重复用同一个实词
  const seen = new Map<string, number>()
  for (const w of ws) {
    const k = w.toLowerCase()
    if (k.length >= 5 && !STOP.has(k))
      seen.set(k, (seen.get(k) ?? 0) + 1)
  }
  const dup = [
    ...seen.entries(),
  ].find(([, n]) => n >= 2)
  if (dup) {
    issues.push({
      type: 'repeat',
      label: ISSUE_LABEL.repeat,
      tip: `“${dup[0]}”在这句用了 ${dup[1]} 次，换个同义词或用代词指代。`,
      match: dup[0],
    })
  }

  if (task === 'task1' && /\bI\b|\b[Mm]y\b|\bme\b/.test(text))
    issues.push({ type: 'first-person', label: ISSUE_LABEL['first-person'], tip: '小作文客观描述图表，不写个人观点，避免 I / my。' })

  return issues
}

export function checkSentences(essay: string, task: 'task1' | 'task2' = 'task2'): SentenceCheckResult {
  const paragraphs: CheckedSentence[][] = []
  const counts: Partial<Record<IssueType, number>> = {}
  let index = 0
  let flagged = 0
  for (const para of essay.split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean)) {
    const out: CheckedSentence[] = []
    for (const text of splitSentences(para)) {
      const issues = checkSentence(text, task)
      index++
      if (issues.length)
        flagged++
      for (const i of issues)
        counts[i.type] = (counts[i.type] ?? 0) + 1
      out.push({ text, index, issues })
    }
    if (out.length)
      paragraphs.push(out)
  }
  return {
    paragraphs,
    flagged,
    total: index,
    counts,
  }
}
