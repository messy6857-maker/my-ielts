import { describe, expect, it } from 'vitest'
import { checkSentences } from '../src/utils/sentenceCheck'

function types(text: string, task: 'task1' | 'task2' = 'task2') {
  return checkSentences(text, task).paragraphs.flat().flatMap(s => s.issues.map(i => i.type))
}

describe('rule-based sentence check', () => {
  it('passes a clean academic paragraph', () => {
    const essay = 'Many people believe that technology has improved education. However, others argue that it distracts students from learning. In my opinion, the benefits outweigh the drawbacks.'
    const r = checkSentences(essay)
    expect(r.total).toBe(3)
    expect(r.flagged).toBe(0)
  })
  it('flags contractions and informal words with a replacement', () => {
    const r = checkSentences('Kids don\'t read books any more because of the internet.')
    const issues = r.paragraphs[0][0].issues
    expect(issues.find(i => i.type === 'contraction')?.tip).toContain('do not')
    expect(issues.find(i => i.type === 'informal')?.tip).toContain('children')
    // 一句里的多个口语词合并成一条
    const many = checkSentences('A lot of kids watch TV.').paragraphs[0][0].issues.filter(i => i.type === 'informal')
    expect(many).toHaveLength(1)
    expect(many[0].tip).toContain('a great deal of')
    expect(many[0].tip).toContain('children')
  })
  it('flags sentence starters, fragments and capitals', () => {
    expect(types('But this is not always true for everyone.')).toContain('starter')
    expect(types('Because the price of housing keeps rising.')).toContain('fragment')
    expect(types('the number of visitors rose sharply in 2010.')).toContain('capital')
  })
  it('flags comma splices but not introductory phrases', () => {
    expect(types('Technology is useful in many ways, it is also harmful to children.')).toContain('splice')
    expect(types('In the year 2010, it was the most popular destination.')).not.toContain('splice')
    expect(types('If people work harder, they will earn more money.')).not.toContain('splice')
  })
  it('flags agreement and article mistakes conservatively', () => {
    expect(types('People is becoming more aware of the environment.')).toContain('agreement')
    expect(types('Does it have any real advantages for society?')).not.toContain('agreement')
    expect(types('This is a important issue for governments.')).toContain('article')
    expect(types('Students need a university degree and an hour of practice.')).not.toContain('article')
  })
  it('flags long sentences, repeats and first person in task 1', () => {
    const long = `${'The government should invest more money in public transport '.repeat(4)}today.`
    expect(types(long)).toContain('long')
    expect(types('Pollution causes serious problems, and pollution affects health.')).toContain('repeat')
    expect(types('I can see that sales increased over the period.', 'task1')).toContain('first-person')
    expect(types('I can see that sales increased over the period.', 'task2')).not.toContain('first-person')
  })
  it('numbers sentences across paragraphs', () => {
    const r = checkSentences('First paragraph is here. Second sentence follows.\n\nNew paragraph starts now.')
    expect(r.paragraphs).toHaveLength(2)
    expect(r.paragraphs[1][0].index).toBe(3)
  })
})
