<script setup lang="ts">
// 雅思考试：分项练习、做题方法、限时模考、我的记录都从这里进
defineOptions({ name: 'IeltsPage' })

const GROUPS = [
  {
    title: '分项练习',
    entries: [
      {
        id: 'listening',
        icon: 'i-ph-headphones-duotone',
        tone: 'tile tile-sky',
        title: '听力',
        desc: '精听练习：逐句精听、听写',
        to: '/listening/intensive',
      },
      {
        id: 'reading',
        icon: 'i-ph-book-open-text-duotone',
        tone: 'tile tile-teal',
        title: '阅读',
        desc: '剑桥 18–21 阅读真题，限时作答',
        to: '/mock/reading-test',
      },
      {
        id: 'writing',
        icon: 'i-ph-pen-nib-duotone',
        tone: 'tile tile-amber',
        title: '写作',
        desc: '100 句翻译、大小作文和 AI 批改',
        to: '/writing',
      },
      {
        id: 'speaking',
        icon: 'i-ph-microphone-duotone',
        tone: 'tile tile-rose',
        title: '口语',
        desc: 'Part 1/2/3 真题，计时录音自测',
        to: '/speaking',
      },
      {
        id: 'grammar',
        icon: 'i-ph-puzzle-piece-duotone',
        tone: 'tile tile-emerald',
        title: '语法',
        desc: '基础语法讲义和思维导图',
        to: '/grammar',
      },
    ],
  },
  {
    title: '考试',
    entries: [
      {
        id: 'guide',
        icon: 'i-ph-compass-duotone',
        tone: 'tile tile-indigo',
        title: '做题方法',
        desc: '听说读写各自的题型和做题技巧',
        to: '/ielts/guide',
      },
      {
        id: 'mock',
        icon: 'i-ph-timer-duotone',
        tone: 'tile tile-blue',
        title: '限时模考',
        desc: '剑桥 18–21 听力、阅读真题，限时作答',
        to: '/mock/listening-test',
      },
      {
        id: 'records',
        icon: 'i-ph-chart-bar-duotone',
        tone: 'tile tile-violet',
        title: '我的记录',
        desc: '模考成绩和作文、口语批改记录',
        to: '/mock/history',
      },
    ],
  },
]
</script>

<template>
  <div class="page">
    <h1 class="mb-6 page-title">
      雅思考试
    </h1>
    <section v-for="g in GROUPS" :key="g.title" class="mb-8">
      <h2 class="section-label">
        {{ g.title }}
      </h2>
      <div class="grid gap-4 lg:grid-cols-3 sm:grid-cols-2">
        <RouterLink
          v-for="e in g.entries"
          :key="e.id"
          :to="e.to"
          :data-entry="e.id"
          class="group card-link flex gap-4 p-5"
        >
          <span :class="e.tone" aria-hidden="true"><i :class="e.icon" /></span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center text-gray-900 font-semibold dark:text-white">
              {{ e.title }}
              <i class="i-ph-arrow-right ml-auto text-gray-300 transition group-hover:translate-x-0.5 dark:text-gray-600 group-hover:text-primary-500" aria-hidden="true" />
            </div>
            <div class="mt-1 text-sm text-gray-500 leading-6 dark:text-gray-400">
              {{ e.desc }}
            </div>
          </div>
        </RouterLink>
      </div>
    </section>
  </div>
</template>
