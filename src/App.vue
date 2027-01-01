<script setup>
import AppDialog from './components/AppDialog.vue'
import { onSyncApplied } from './composables/syncClient'
import { appOutdated, reloadApp, startAppUpdateWatch } from './composables/useAppUpdate'
import {
  accountNotices,
  dismissAccountNotice,
  hasPendingGuestMigration,
  storageFailures,
  useAuth,
} from './composables/useAuth'
import { initSingleAudio, stopAllAudio } from './composables/useSingleAudio'

// 全站单音频：同一时间只播放一个音频，点新的自动暂停旧的
initSingleAudio()
// 网站更新后，还开着的旧页签提示刷新
startAppUpdateWatch()
const updateNoticeClosed = ref(false)
// 断网提示：网站代码已全部离线缓存，听过的发音也在缓存里；学习记录存在本机，联网后自动同步
const online = useOnline()
const { currentUser, loggingOut } = useAuth()
const router = useRouter()
const guestPending = ref(false)
const guestNoticeClosed = ref(false)
function refreshGuestPending() {
  guestPending.value
    = !!currentUser.value && hasPendingGuestMigration(currentUser.value)
}
watch(
  currentUser,
  () => {
    guestNoticeClosed.value = false
    refreshGuestPending()
  },
  { immediate: true },
)
const offGuestPending = onSyncApplied(refreshGuestPending)
onUnmounted(offGuestPending)
async function continueGuest() {
  const result = await useAuth().logout()
  if (!result.cancelled)
    router.replace('/')
}
router.afterEach((_to, _from, failure) => {
  if (!failure)
    stopAllAudio()
})
watch(currentUser, (user, previous) => {
  if (
    previous
    && user !== previous
    && !router.currentRoute.value.path.startsWith('/mock/')
  ) {
    router.replace('/')
  }
})
// 存储失败横幅：会话内可关闭；失败列表变化（新 key 失败或旧失败清除后重现）时自动重现。
const storageBannerClosed = ref(false)
watch(storageFailures, () => {
  storageBannerClosed.value = false
})
</script>

<template>
  <TheHeader />
  <div aria-hidden="true" class="h-16" />
  <aside
    class="fixed right-2 top-16 z-40 max-h-[45vh] max-w-lg overflow-y-auto"
    aria-label="账号与保存通知"
  >
    <p
      v-if="guestPending && !guestNoticeClosed"
      role="status"
      class="mx-4 mt-2 rounded bg-amber-50 p-3 text-sm text-amber-900"
    >
      首次云端拉取尚未完成，游客进度仍在本机保留。联网后会补合并；也可<button
        class="underline"
        @click="continueGuest"
      >
        继续以游客身份学习
      </button>。<button class="ml-2 underline" @click="guestNoticeClosed = true">
        暂时关闭
      </button>
    </p>
    <p
      v-if="!online"
      role="status"
      class="mx-4 mt-2 flex items-center gap-2 border border-gray-300 rounded bg-gray-50 p-3 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
    >
      <span class="i-ph-wifi-slash-duotone shrink-0 text-base" aria-hidden="true" />
      现在离线：单词、阅读等内容照常可用，没听过的发音和模考音频需要联网。学习进度存在本机，联网后自动同步。
    </p>
    <p
      v-if="appOutdated && !updateNoticeClosed"
      role="status"
      class="mx-4 mt-2 border border-blue-300 rounded bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-900 dark:text-blue-100"
    >
      网站已更新，请先保存正在做的内容，再刷新页面使用新版。<button class="ml-2 underline" @click="reloadApp">
        立即刷新
      </button><button class="ml-2 underline" @click="updateNoticeClosed = true">
        稍后
      </button>
    </p>
    <div
      v-for="notice in accountNotices"
      :key="notice.id"
      role="alert"
      class="mx-4 mt-2 border border-amber-300 rounded bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900 dark:text-amber-100"
    >
      {{ notice.message }}
      <button class="ml-2 underline" @click="dismissAccountNotice(notice.id)">
        知道了
      </button>
    </div>
    <div
      v-if="storageFailures.length && !storageBannerClosed"
      role="alert"
      class="mx-4 mt-2 border border-red-300 bg-red-50 p-3 text-sm text-red-800"
    >
      有学习记录未能写入本机。请先
      <RouterLink to="/settings" class="underline">
        导出备份并清理空间
      </RouterLink>，不要关闭页面。
      <button class="ml-2 underline" @click="storageBannerClosed = true">
        知道了
      </button>
    </div>
  </aside>
  <div
    v-if="loggingOut"
    role="status"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 text-white"
  >
    正在保存记录并退出…
  </div>
  <!-- <div class="flex flex-1 overflow-hidden bg-gray-50 pt-16 dark:bg-gray-900">
    <div
      class="relative mx-auto h-full w-full max-w-screen-2xl overflow-y-auto bg-gray-50 dark:bg-gray-900 dark:text-white"
    />
  </div> -->
  <!-- 注意：外层 overflow-hidden + 内层 h-full overflow-y-auto 实际并不滚动，
    页面走 body 滚动；且 overflow-hidden 会截断后代 position: sticky，需要
    sticky 的页面须走 body class workaround（见模考听力页）。不要误以为
    内层是滚动区，也不要轻易简化此结构。 -->
  <div
    class="flex flex-1 overflow-hidden bg-gray-50 pb-16 leading-8 dark:bg-gray-900"
  >
    <div
      class="relative mx-auto h-full w-full max-w-screen-2xl overflow-y-auto bg-gray-50 dark:bg-gray-900 dark:text-white"
    >
      <div :inert="loggingOut ? true : undefined">
        <!-- 页面切换淡入；按路由记录分 key，同一页换参数（如换一套模考）不重建页面 -->
        <RouterView v-slot="{ Component, route: viewRoute }">
          <Transition name="page">
            <div :key="viewRoute.matched[0]?.path ?? viewRoute.path">
              <component :is="Component" />
            </div>
          </Transition>
        </RouterView>
      </div>
    </div>
  </div>

  <PageBookmark />
  <TheFooter />
  <!-- 给手机底部标签栏留出位置 -->
  <div aria-hidden="true" class="h-14 shrink-0 lg:hidden" />
  <AppDialog />
</template>
