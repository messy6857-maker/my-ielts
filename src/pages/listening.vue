<script setup lang="ts">
// 听力下面两种页面：精听练习（雅思考试里）和听力单词表（背单词 → 查单词表里）
const route = useRoute()
const isWordTable = computed(() => ['/listening/keyword', '/listening/corpus'].includes(route.path))
</script>

<template>
  <div class="page-wide">
    <div
      class="mb-4"
      :class="isWordTable ? 'card p-4 sm:p-6' : ''"
    >
      <SectionTabs v-if="isWordTable" group="words" />
      <div v-else class="mb-4">
        <StudyBack to="/ielts" label="雅思考试" />
      </div>
      <router-view />
    </div>
  </div>
</template>
