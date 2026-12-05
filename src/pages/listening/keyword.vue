<script setup>
import { resolveAudioUrl } from '../../composables/useAudio'

import { useAudioGroup } from '../../composables/useAudioGroup'
import words from './listening179.json'

const managedAudio = useAudioGroup()

const ws = reactive(words)
function play(word) {
  managedAudio.play(resolveAudioUrl(`179_audios/${word}.mp3`), word)
}

const keyword = ref('')
// 搜索框：按单词或释义过滤（忽略大小写）
const filteredWs = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw)
    return ws
  return ws.filter(
    w =>
      w.word.toLowerCase().includes(kw)
      || (w.meaning || '').toLowerCase().includes(kw)
      || w.replace.some(v => v.toLowerCase().includes(kw)),
  )
})
</script>

<template>
  <!-- Card header -->
  <div class="mt-6 items-center justify-between lg:flex">
    <div class="mb-4 lg:mb-0">
      <h3 class="mb-2 text-xl text-gray-900 font-bold dark:text-white">
        听力 179 考点词
      </h3>
      <span class="text-base text-gray-500 font-normal dark:text-gray-400">考点词以及对应的同义替换</span>
    </div>
    <div class="items-center sm:flex">
      <div class="flex items-center">
        <!-- <input type="text" name="email" class="ml-3 block w-full border border-gray-300 rounded-lg bg-gray-50 p-2.5 text-gray-900 dark:border-gray-600 focus:border-primary-500 dark:bg-gray-700 sm:text-sm dark:text-white focus:ring-primary-500 dark:focus:border-primary-500 dark:focus:ring-primary-500 dark:placeholder-gray-400" placeholder="关键词"> -->
        <div class="relative ml-2 flex-1">
          <div
            class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3"
          >
            <svg
              class="h-4 w-4 text-gray-500 dark:text-gray-400"
              aria-hidden="true"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 20 20"
            >
              <path
                stroke="currentColor"
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z"
              />
            </svg>
          </div>
          <input
            v-model="keyword"
            type="search"
            class="block w-full field pl-10"
            placeholder="搜索"
          >
        </div>
      </div>
    </div>
  </div>
  <div class="mt-6">
    <p class="mb-2 flex items-center gap-1 text-xs text-gray-400 sm:hidden">
      <i class="i-ph-hand-swipe-left inline-block" aria-hidden="true" />表格可左右滑动，查看完整内容
    </p>
    <div class="overflow-x-auto rounded-lg">
      <table
        class="min-w-[720px] w-full text-left text-sm text-gray-500 dark:text-gray-400"
      >
        <thead
          class="bg-gray-50 text-xs text-gray-700 uppercase dark:bg-gray-900/50 dark:text-gray-400"
        >
          <tr>
            <th class="w-0 px-3 py-3 sm:px-6">
              #
            </th>
            <th class="w-0 px-3 py-3 sm:px-6" />
            <th scope="col" class="w-0 px-3 py-3 sm:px-6">
              考点词
            </th>
            <th scope="col" class="w-0 px-3 py-3 sm:px-6">
              词性
            </th>
            <th scope="col" class="min-w-[8rem] px-3 py-3 sm:w-80 sm:px-6">
              词义
            </th>
            <th scope="col" class="px-3 py-3 sm:px-6">
              同义替换
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="w in filteredWs"
            :key="w.index"
            class="border-b bg-white dark:border-gray-700 dark:bg-gray-800"
          >
            <td class="px-3 py-3 sm:px-6 sm:py-4">
              {{ w.index }}
            </td>
            <td class="px-3 py-3 sm:px-6 sm:py-4">
              <a
                href="javascript:;"
                class="i-carbon-volume-up-filled block"
                @click="play(w.word)"
              />
            </td>
            <th
              scope="row"
              class="whitespace-nowrap px-3 py-3 text-gray-900 font-medium sm:px-6 sm:py-4 dark:text-white"
            >
              <a
                class="hover:underline"
                :title="`在剑桥词典中查询 ${w.word}`"
                :href="`https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${w.word}`"
                target="_blank" rel="noopener noreferrer"
              >{{ w.word }}</a>
            </th>
            <td class="px-3 py-3 italic sm:px-6 sm:py-4">
              {{ w.type || '短语' }}
            </td>
            <td class="px-3 py-3 sm:px-6 sm:py-4">
              {{ w.meaning }}
            </td>
            <td class="px-3 py-3 sm:px-6 sm:py-4">
              {{ w.replace.join(', ') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
