<script setup lang="ts">
import ImageViewer from '../../components/ImageViewer.vue'
import { isDark } from '../../composables/dark'
import { downloadMediaFile, resolveMediaUrl } from '../../composables/useAudio'

const assetBase = import.meta.env.BASE_URL
const mapUrl = computed(() => `${assetBase}grammar/map-${isDark.value ? 'dark' : 'light'}.svg`)
// 放大查看用深色版：查看器是黑底，浅色版的深色文字在黑底上看不见
const viewerUrl = `${assetBase}grammar/map-dark.svg`
const viewerOpen = ref(false)
const handoutPath = 'grammar/雅思基础语法配套课程讲义.pdf'
const handoutName = '雅思基础语法配套课程讲义.pdf'
const handoutUrl = resolveMediaUrl(handoutPath)

async function onHandoutClick(event: MouseEvent) {
  // Keep Ctrl/Cmd/middle-click as normal navigation.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
    return
  event.preventDefault()
  await downloadMediaFile(handoutPath, handoutName)
}
</script>

<template>
  <div class="page-wide">
    <div class="mb-4">
      <StudyBack to="/ielts" label="雅思考试" />
    </div>
    <h1 class="mb-5 page-title">
      基础语法
    </h1>
    <div class="mb-6 card p-4 leading-relaxed sm:p-6">
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-info-duotone text-lg text-primary-600 dark:text-primary-400" />
        概述
      </h3>
      <div class="mb-6 text-gray-600 dark:text-gray-300">
        我尝试过很多语法教程最终都没有学下去，只有这个版本取出了最需要的部分；学完这个就会分析长难句了！
      </div>
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-file-pdf-duotone text-lg text-rose-500" />
        讲义
      </h3>
      <div class="mb-6 text-gray-600 dark:text-gray-300">
        视频配套讲义：
        <a
          class="inline-flex items-center gap-1 break-all text-sm link"
          :href="handoutUrl"
          :download="handoutName"
          @click="onHandoutClick"
        ><i class="i-ph-download-simple inline-block shrink-0" />{{ handoutName }}</a>
      </div>

      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-tree-structure-duotone text-lg text-emerald-500" />
        思维导图
      </h3>
      <div>
        <p class="mb-3 text-gray-600 dark:text-gray-300">
          听完课跟着老师画的，使用的百度脑图。图比较大，点击图片可以放大查看，或
          <a
            class="link"
            :href="mapUrl"
            target="_blank"
            rel="noopener"
          >在新标签页打开</a>。
        </p>
        <button
          type="button"
          class="block w-full cursor-zoom-in overflow-hidden rounded-xl ring-1 ring-gray-200 transition dark:ring-gray-700 hover:ring-primary-300"
          aria-label="放大查看雅思基础语法思维导图"
          @click="viewerOpen = true"
        >
          <img
            :src="mapUrl"
            alt="雅思基础语法思维导图"
            class="w-full"
            loading="lazy"
          >
        </button>
        <ImageViewer
          v-if="viewerOpen"
          :src="viewerUrl"
          alt="雅思基础语法思维导图（放大）"
          @close="viewerOpen = false"
        />
      </div>
    </div>
  </div>
</template>
