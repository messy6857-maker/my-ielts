import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const ensureSynonymMeanings = vi.fn()
vi.mock('../src/pages/vocabulary/vocabExtras', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/pages/vocabulary/vocabExtras')>()
  return {
    ...real,
    ensureMnemonic: vi.fn(),
    ensureSynonymMeanings,
  }
})

const card = {
  key: 'vocabulary:1',
  deck: 'vocabulary',
  id: 1,
  word: 'big',
  spellings: ['big'],
  pos: 'adj.',
  meaning: '大的',
  chapter: 'c',
  synonyms: [],
  remark: '',
  note: '',
  example: 'A big house.',
  extra: '',
  hintWords: [],
}
const info = {
  word: 'big',
  examples: [],
  synonyms: ['large'],
}

it('downloads synonym meanings only when 更多 is opened (or auto-opened for a hard word)', async () => {
  const Hints = (await import('../src/components/VocabCardHints.vue')).default
  const w = mount(Hints, {
    props: { card, wordInfo: info } as any,
  })
  expect(ensureSynonymMeanings).not.toHaveBeenCalled()
  const details = w.find('details[data-more]')
  ;(details.element as HTMLDetailsElement).open = true
  await details.trigger('toggle')
  await nextTick()
  expect(ensureSynonymMeanings).toHaveBeenCalledTimes(1)
  w.unmount()

  ensureSynonymMeanings.mockClear()
  const hard = mount(Hints, {
    props: { card, wordInfo: info, lapses: 2 } as any,
  })
  expect(ensureSynonymMeanings).toHaveBeenCalledTimes(1)
  hard.unmount()

  ensureSynonymMeanings.mockClear()
  const none = mount(Hints, {
    props: {
      card,
      wordInfo: { ...info, synonyms: [] },
      lapses: 2,
    } as any,
  })
  expect(ensureSynonymMeanings).not.toHaveBeenCalled()
  none.unmount()
})
