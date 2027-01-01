<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  clearQuarantinedKeys,
  getQuarantinedKeys,
  getRejectedReason,
  REJECTED_REASON_LABELS,
  unquarantineKeys,
} from '../composables/syncClient'
import {
  AI_PROVIDERS,
  aiSettingsState,
  claimLegacyAISettings,
  detectAIProvider,
  discardLegacyAISettings,
  getAISettings,
  getModelOption,
  getProviderForBaseUrl,
  hasAISettings,
  legacyAISettingsInfo,
  legacyClaimConflicts,
  MODEL_STRENGTH_LABELS,
  modelSupportsReasoningEffort,
  reasoningEffortForProvider,
  rebindKeyForBaseUrl,
  saveAISettings,
  switchProviderSettings,
  testAIConnection,
} from '../composables/useAISettings'
import { useAuth } from '../composables/useAuth'
import { chooseDialog, confirmDialog } from '../composables/useDialog'
import { useGoBack } from '../composables/useGoBack'
import { useDailyStudyGoal } from '../composables/useStudyTimer'
import { useSync } from '../composables/useSync'
import { pruneArchives } from '../utils/archives'
import {
  downloadStudyBackup,
  previewStudyBackup,
  restoreStudyBackup,
} from '../utils/backup'
import { decodeId, subscribeStorage } from '../utils/storage'

const { currentUser } = useAuth()
const { rejectedNotice, dismissRejectedNotice, pushNow } = useSync()
// C-07：每日学习目标（分钟），按账号存、跨设备同步；输入即保存（15–480 分钟）。
const { minutes: goalMinutes, setMinutes: setGoalMinutes } = useDailyStudyGoal()
const goalMinutesInput = computed({
  get: () => goalMinutes.value,
  set: (v: number) => setGoalMinutes(v),
})
const language = ref(
  localStorage.getItem('myielts_tts_language') === 'en-GB'
    ? 'en-GB'
    : 'en-US',
)
watch(language, value => localStorage.setItem('myielts_tts_language', value))
const importText = ref('')
const importGuest = ref(false)
const importMessage = ref('')
const importPreview = computed(() => {
  try {
    return importText.value
      ? previewStudyBackup(importText.value, importGuest.value)
      : null
  }
  catch {
    return null
  }
})
let backupSelection = 0
async function chooseBackup(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file)
    return
  backupSelection++
  importText.value = ''
  if (file.size > 30 * 1024 * 1024) {
    importMessage.value = '备份超过 30MB，请先拆分文件'
    return
  }
  const selection = ++backupSelection
  let text: string
  try {
    text = await file.text()
  }
  catch {
    if (selection === backupSelection)
      importMessage.value = '备份读取失败，请重新选择文件'
    return
  }
  if (selection !== backupSelection)
    return
  importText.value = text
  importMessage.value = importPreview.value
    ? ''
    : '备份格式无效，未写入任何数据'
}
function restoreBackup() {
  if (!importPreview.value)
    return
  const result = restoreStudyBackup(importPreview.value, currentUser.value)
  importMessage.value = `已合并 ${result.imported} 条；保留本机较新版本 ${result.keptNewer} 条；失败 ${result.failed} 条。`
  if (!result.failed)
    importText.value = ''
}
const backup = () => downloadStudyBackup(currentUser.value)
const cleanupArchives = () => pruneArchives(currentUser.value)
// 服务端拒绝的同步条目（格式异常）：已隔离不再上传，本机记录仍在，导出备份可取回
const quarantined = ref<string[]>([])
function refreshQuarantined() {
  quarantined.value = getQuarantinedKeys(currentUser.value)
}
watch(currentUser, refreshQuarantined, { immediate: true })
watch(rejectedNotice, refreshQuarantined)
const offQuarantine = subscribeStorage((key) => {
  if (!key || key.startsWith('myielts_sync_quarantined'))
    refreshQuarantined()
})
onUnmounted(offQuarantine)
// entry 键形如 myielts_u_<用户>_<表>__entry_<hex>：用现有 decodeId 还原记录 ID，
// 用户才能辨认被隔离的是哪条记录（用户名含下划线时不硬拆，只还原 ID 部分）。
function describeQuarantinedKey(k: string) {
  const idx = k.indexOf('__entry_')
  if (idx === -1)
    return k
  const id = decodeId(k.slice(idx + 8))
  return id === null
    ? k
    : `${k.slice(0, idx)} · ${id}`
}
function rejectedReasonLabel(k: string) {
  const r = getRejectedReason(currentUser.value, k)
  return r ? REJECTED_REASON_LABELS[r] : ''
}
async function unquarantineOne(k: string) {
  if (!currentUser.value)
    return
  unquarantineKeys(currentUser.value, [k])
  refreshQuarantined()
  await pushNow(true)
  refreshQuarantined()
}
async function clearQuarantine() {
  clearQuarantinedKeys(currentUser.value)
  dismissRejectedNotice()
  refreshQuarantined()
  await pushNow(true)
  refreshQuarantined()
}
const { goBack } = useGoBack('/')

const form = ref({
  ...getAISettings(),
})
// 旧版（所有账号共用）的 AI 设置：不知道属于谁，由当前用户认领或删除
const legacyAI = ref(legacyAISettingsInfo())
const legacyMsg = ref('')
function reloadAIForm() {
  form.value = {
    ...getAISettings(),
  }
  aiSettingsState.value = getAISettings()
  legacyAI.value = legacyAISettingsInfo()
}
// AI 设置按账号分开保存：切换账号/退出时换成该身份自己的设置
watch(currentUser, reloadAIForm)
async function claimLegacyAI() {
  // 保存前会重新核对冲突：期间其他页签改了 AI 设置（新增或改了冲突的 Key）时什么都不保存，
  // 按最新情况重新问一次，不把没确认过的选择套到新 Key 上
  let notice = ''
  for (let round = 0; round < 3; round++) {
    const who = currentUser.value
      ? `账号「${currentUser.value}」`
      : '游客'
    const conflicts = legacyClaimConflicts()
    const decisions: Record<string, 'legacy' | 'current'> = {}
    if (conflicts.length) {
      const lines = conflicts
        .map(c => `${c.label}：旧设置末 4 位 ${c.legacyTail}，${who}现在的末 4 位 ${c.currentTail}`)
        .join('\n')
      const choice = await chooseDialog(
        `${notice}把这份旧设置认领给${who}。以下地址两边各有一个不同的 Key：\n${lines}\n要保留哪一个？其他地址的 Key 都会合并保留，每个 Key 仍跟着原来的地址。`,
        { confirmText: '用旧设置的 Key', cancelText: '保留现在的 Key' },
      )
      if (choice === 'dismiss')
        return
      for (const c of conflicts) {
        decisions[c.provider] = choice === 'confirm'
          ? 'legacy'
          : 'current'
      }
    }
    else {
      const ok = await confirmDialog(
        `${notice}${hasAISettings()
          ? `把这份旧设置认领给${who}？会与${who}现在的 AI 设置合并，各地址的 Key 都保留；认领后其他账号和游客都看不到它。`
          : `把这份旧设置认领给${who}？认领后其他账号和游客都看不到它。`}`,
        { confirmText: '认领' },
      )
      if (!ok)
        return
    }
    const result = claimLegacyAISettings(decisions, conflicts)
    if (result === 'changed') {
      notice = 'AI 设置刚在其他页签改过，请按最新情况重新确认。\n'
      continue
    }
    legacyMsg.value = result === 'claimed'
      ? ''
      : '认领失败：旧设置已不存在或无法保存'
    reloadAIForm()
    return
  }
  legacyMsg.value = 'AI 设置在其他页签反复变化，暂未认领，请稍后再试'
  reloadAIForm()
}
async function discardLegacyAI() {
  if (!(await confirmDialog('删除这份旧版共用的 AI 设置？删除后无法恢复。', { danger: true, confirmText: '删除' })))
    return
  discardLegacyAISettings()
  reloadAIForm()
}
let detectRevision = 0
const saved = ref(false)
const testing = ref(false)
const testMsg = ref('')
const testOk = ref(false)
const showKey = ref(false)
/** 当前地址对应的服务商（手动改过地址则为 null，即自定义）。 */
const selectedProvider = computed(() => getProviderForBaseUrl(form.value.baseUrl))
/** 当前服务商的模型列表（自定义地址时为空，只剩自定义模型输入框）。 */
const providerModels = computed(() => selectedProvider.value?.models ?? [])
/** 模型下拉框的值：当前模型在列表里就选它，否则走“自定义模型”。 */
const modelSelectValue = computed(() =>
  providerModels.value.some(m => m.id === form.value.model.trim())
    ? form.value.model.trim()
    : '__custom__',
)
/** 当前模型的强度信息（自定义模型没有）。 */
const modelOption = computed(() =>
  selectedProvider.value
    ? getModelOption(selectedProvider.value.id, form.value.model.trim())
    : null,
)
/** 推理强度选择只对支持 reasoning_effort 的模型显示（DeepSeek 全系、OpenAI o 系列）。 */
const showReasoningEffort = computed(() =>
  selectedProvider.value
    ? modelSupportsReasoningEffort(selectedProvider.value.id, form.value.model.trim())
    : false,
)
const reasoningEffortInput = computed({
  get: () => reasoningEffortForProvider(selectedProvider.value?.id ?? '', form.value.reasoningEffort),
  set: (value) => { form.value.reasoningEffort = value },
})
/** 已保存到存储里的各地址 Key（切地址时没保存的新 Key 不顶替它们） */
function savedAIKeys(): Record<string, string> {
  return getAISettings().apiKeys ?? {}
}
/** 点服务商预设：填地址；当前模型不在该服务商列表里时换成它的第一个模型；
 *  Key 也跟着换到该服务商存过的（没填过就是空），当前 Key 先存回旧服务商名下。 */
function selectProvider(provider: (typeof AI_PROVIDERS)[number]) {
  form.value = switchProviderSettings(form.value, provider, savedAIKeys())
}
/** 手动改 API 地址：和点预设同一套切换逻辑，Key 换成新地址存过的（没有就清空），不带着旧 Key 去测试或保存 */
function onBaseUrlInput(event: Event) {
  const baseUrl = (event.target as HTMLInputElement).value
  form.value = rebindKeyForBaseUrl({ ...form.value, baseUrl }, form.value.baseUrl, savedAIKeys())
}
function onModelSelect(value: string) {
  if (value === '__custom__')
    return
  form.value.model = value
}

function onSave() {
  detectRevision++
  saveAISettings({
    baseUrl: form.value.baseUrl.trim(),
    apiKey: form.value.apiKey.trim(),
    model: form.value.model.trim(),
    reasoningEffort: form.value.reasoningEffort ?? 'medium',
    apiKeys: form.value.apiKeys,
  })
  aiSettingsState.value = getAISettings()
  saved.value = true
  setTimeout(() => (saved.value = false), 2000)
}

async function onTest() {
  testing.value = true
  testMsg.value = ''
  try {
    testMsg.value = await testAIConnection({ ...form.value })
    testOk.value = true
  }
  catch (e) {
    testMsg.value = e instanceof Error
      ? e.message
      : '连接失败'
    testOk.value = false
  }
  finally {
    testing.value = false
  }
}
const detecting = ref(false)
const detectMsg = ref('')
const detectOk = ref(false)
watch([
  () => form.value.apiKey,
  () => form.value.baseUrl,
  () => form.value.model,
  currentUser,
], () => {
  detectRevision++
  detectMsg.value = ''
}, { flush: 'sync' })
onUnmounted(() => {
  detectRevision++
})

/** 按 Key 格式识别服务商（本机判断，不发请求），命中后自动填地址、设该家默认模型。 */
async function onDetect() {
  const key = form.value.apiKey.trim()
  if (detecting.value || !key)
    return
  const revision = detectRevision
  detecting.value = true
  detectMsg.value = ''
  try {
    const result = await detectAIProvider(key)
    if (revision !== detectRevision)
      return
    const provider = AI_PROVIDERS.find(p => p.id === result.provider)
    form.value.baseUrl = result.baseUrl
    if (provider) {
      form.value.model = provider.models[0].id
      // 刚识别出的 Key 就属于这家，记到它名下（切换回来还能看到）
      form.value.apiKeys = {
        ...(form.value.apiKeys ?? {}),
        [provider.id]: key,
      }
    }
    detectMsg.value = `已识别为 ${result.label}，模型已设为 ${provider?.models[0].label ?? form.value.model}，点“保存”即可用`
    detectOk.value = true
  }
  catch (e) {
    if (revision !== detectRevision)
      return
    detectMsg.value = e instanceof Error
      ? e.message
      : '识别失败'
    detectOk.value = false
  }
  finally {
    detecting.value = false
  }
}
</script>

<template>
  <div class="page-narrow">
    <button
      class="mb-2 btn-ghost px-2.5 py-1.5 text-gray-500 -ml-2.5 dark:text-gray-400"
      @click="goBack"
    >
      <i class="i-ph-arrow-left" aria-hidden="true" />返回
    </button>
    <h2 class="mb-6 page-title">
      设置
    </h2>

    <section
      class="mb-6 card p-5 sm:p-6"
      data-settings-lists
    >
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-folders-duotone text-lg text-primary-500" aria-hidden="true" />我的词表
      </h3>
      <p class="mb-4 text-sm text-gray-500 leading-6 dark:text-gray-400">
        自己整理想背的单词，建好后在背单词里练。
      </p>
      <RouterLink to="/study/lists" class="btn-secondary">
        管理我的词表 →
      </RouterLink>
    </section>

    <section
      class="mb-6 card p-5 sm:p-6"
    >
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-floppy-disk-duotone text-lg text-primary-500" aria-hidden="true" />学习记录与朗读
      </h3>
      <p class="mb-2 text-sm text-gray-500 leading-6 dark:text-gray-400">
        把学习记录和作文草稿存成一个文件。
      </p>
      <details class="mb-4 text-sm text-gray-500 leading-6 dark:text-gray-400">
        <summary class="cursor-pointer">
          备份和存档说明
        </summary>
        <p class="mt-2">
          备份不包含密码、登录令牌或 API Key。AI 评分存档：新版写作保留最近 30 份、不超过 1 MiB；口语与旧版作文评分永久保留，可手动清理，建议先导出备份。
        </p>
      </details>
      <button class="mr-2 btn-secondary" @click="backup">
        导出学习备份
      </button>
      <button class="btn-secondary" @click="cleanupArchives">
        整理旧评分存档
      </button>
      <label class="mt-5 block text-sm text-gray-700 dark:text-gray-200">每日学习目标
        <input
          v-model.number="goalMinutesInput"
          type="number"
          min="15"
          max="480"
          step="5"
          class="ml-2 w-24 field"
        >
        分钟
      </label>
      <p class="mt-2 text-xs text-gray-500 dark:text-gray-400">
        15–480 分钟，改完立即生效。
      </p>
      <div
        v-if="quarantined.length"
        class="mt-4 border border-amber-300 rounded-lg bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-900/20"
      >
        <p class="text-sm text-amber-800 font-medium dark:text-amber-200">
          ⚠️ 有
          {{ quarantined.length }}
          条学习记录因格式异常被服务端拒绝，已隔离不再随包上传（本机记录仍在，可先导出备份）。
        </p>
        <p
          v-if="rejectedNotice"
          class="mt-1 text-sm text-amber-800 dark:text-amber-200"
        >
          {{ rejectedNotice }}
        </p>
        <ul class="mt-2 max-h-32 overflow-auto break-all text-xs text-gray-500">
          <li
            v-for="k in quarantined"
            :key="k"
            class="flex items-baseline justify-between gap-2"
          >
            <span>{{ describeQuarantinedKey(k)
            }}<span v-if="rejectedReasonLabel(k)">（{{ rejectedReasonLabel(k) }}）</span></span>
            <button
              class="shrink-0 border rounded px-2 py-0.5 text-xs"
              @click="unquarantineOne(k)"
            >
              解除此条
            </button>
          </li>
        </ul>
        <button
          class="mt-2 border rounded px-3 py-1.5 text-sm"
          @click="clearQuarantine"
        >
          解除隔离（下次同步会再次尝试上传）
        </button>
        <button
          v-if="rejectedNotice"
          class="ml-2 mt-2 border rounded px-3 py-1.5 text-sm"
          @click="dismissRejectedNotice"
        >
          我知道了
        </button>
      </div>
      <label class="mt-5 block text-sm text-gray-700 dark:text-gray-200">朗读偏好
        <select
          v-model="language"
          class="ml-2 field"
        >
          <option value="en-US">美式英语</option>
          <option value="en-GB">英式英语</option>
        </select></label>
      <p class="mt-2 text-xs text-gray-500 dark:text-gray-400">
        实际声音由浏览器和系统已安装的语音决定。
      </p>
    </section>
    <section class="mb-6 card p-5 sm:p-6">
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-upload-simple-duotone text-lg text-primary-500" aria-hidden="true" />恢复学习备份
      </h3>
      <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">
        选一个之前导出的备份文件（.json），预览后再合并到当前身份。
      </p>
      <input type="file" accept="application/json,.json" class="file-input" @change="chooseBackup">
      <label class="my-3 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><input
        v-model="importGuest"
        type="checkbox"
      >读取备份中的游客原始记录</label>
      <p v-if="importPreview" class="rounded-lg bg-gray-50 p-3 text-sm text-gray-600 dark:bg-gray-900/40 dark:text-gray-300">
        来源：{{ importPreview.source || "游客" }}；目标：{{
          currentUser || "当前游客"
        }}；可合并 {{ Object.keys(importPreview.entries).length }} 条，跳过
        {{ importPreview.skipped }}
        条。较新的本机记录及删除标记优先；草稿分别保留。
      </p>
      <button
        v-if="importPreview"
        class="my-3 btn-primary"
        @click="restoreBackup"
      >
        合并到当前身份
      </button>
      <p role="status" class="text-sm text-gray-600 dark:text-gray-300">
        {{ importMessage }}
      </p>
    </section>
    <div
      class="card p-5 sm:p-6"
    >
      <h3 class="mb-2 flex items-center gap-2 card-title">
        <i class="i-ph-robot-duotone text-lg text-primary-500" aria-hidden="true" />AI 批改 / 口语评分
      </h3>
      <p class="mb-2 text-sm text-gray-500 leading-6 dark:text-gray-400">
        选服务商，填 Key，选模型，保存后点“测试连接”。用于作文批改、口语评分和阅读翻译。
      </p>
      <details class="mb-5 text-sm text-gray-500 leading-6 dark:text-gray-400">
        <summary class="cursor-pointer">
          Key 怎么保存、认不出服务商怎么办
        </summary>
        <p class="mt-2">
          填好自己的 Key 后可点“按格式识别服务商”（只在本机看 Key 的格式，不会把 Key 发给任何服务商）；认不出时请手动选服务商、挑模型，再点“测试连接”验证。
          可用于大小作文批改、口语转写评分和每日阅读翻译。
          三项都要填齐（API 地址、密钥、模型）才会启用；未配置时口语页会提示并提供本地 4 项自评清单。
          Key 只保存在本机浏览器，请求经 VPS 中转（浏览器直连第三方会被 CORS 拦截）。
          注意：每个服务商各记一个 Key，切换服务商时密钥框跟着换（没填过就是空）；Key 按账号分开保存（游客单独一份），换账号或退出后不会被别人看到或使用，也不会同步到云端或写进备份。
        </p>
      </details>
      <div
        v-if="legacyAI"
        role="status"
        class="mb-5 border border-amber-300 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200"
      >
        <p>
          这台设备上有一份旧版本保存的 AI 设置（Key 末 4 位：{{ legacyAI.keyTail }}）。旧版本所有账号共用一份设置，无法判断属于谁，所以没有自动分给任何人。
          如果是你的，可以认领到当前身份；不是你的请删除。
        </p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            class="rounded bg-amber-600 px-3 py-1 text-white hover:bg-amber-700"
            @click="claimLegacyAI"
          >
            认领到当前身份
          </button>
          <button
            type="button"
            class="border border-amber-400 rounded px-3 py-1 dark:border-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/50"
            @click="discardLegacyAI"
          >
            删除旧设置
          </button>
        </div>
      </div>
      <p
        v-if="legacyMsg"
        role="alert"
        class="mb-5 text-sm text-red-600 dark:text-red-400"
      >
        {{ legacyMsg }}
      </p>

      <div class="mb-4">
        <span class="mb-1.5 block text-sm text-gray-700 font-medium dark:text-gray-200">服务商</span>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="p in AI_PROVIDERS"
            :key="p.id"
            type="button"
            class="border rounded-lg px-3 py-1.5 text-sm font-medium transition"
            :class="selectedProvider?.id === p.id
              ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
              : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'"
            @click="selectProvider(p)"
          >
            {{ p.label }}
          </button>
          <span
            v-if="!selectedProvider"
            class="self-center text-xs text-gray-400"
          >自定义地址</span>
        </div>
      </div>

      <label class="mb-4 block">
        <span class="mb-1.5 block text-sm text-gray-700 font-medium dark:text-gray-200">API 地址</span>
        <input
          :value="form.baseUrl"
          placeholder="https://api-cdn.thehive.ai/api/v3"
          class="w-full field"
          @input="onBaseUrlInput"
        >
        <span class="mt-1 block text-xs text-gray-400">地址不带 /chat/completions；中转只允许 Hive、OpenAI、DeepSeek 官方三个域名<span v-if="selectedProvider">；{{ selectedProvider.label }} 的 Key 去 {{ selectedProvider.keyHint }} 拿</span></span>
      </label>

      <label class="mb-4 block">
        <span class="mb-1.5 block text-sm text-gray-700 font-medium dark:text-gray-200">API 密钥</span>
        <div class="relative">
          <input
            v-model="form.apiKey"
            :type="showKey ? 'text' : 'password'"
            placeholder="sk-..."
            autocomplete="off"
            class="w-full field pr-12"
          >
          <button
            class="absolute right-2 top-1/2 text-xs text-gray-400 -translate-y-1/2 hover:text-gray-600"
            @click="showKey = !showKey"
          >
            {{ showKey ? "隐藏" : "显示" }}
          </button>
        </div>
      </label>

      <div class="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="btn-secondary"
          :disabled="detecting || !form.apiKey.trim()"
          @click="onDetect"
        >
          <i class="i-ph-magnifying-glass" aria-hidden="true" />{{ detecting ? "识别中…" : "按格式识别服务商" }}
        </button>
        <span
          v-if="detectMsg"
          class="text-sm"
          :class="detectOk ? 'text-green-600' : 'text-red-500'"
        >{{ detectMsg }}</span>
      </div>

      <div class="mb-4">
        <span class="mb-1.5 block text-sm text-gray-700 font-medium dark:text-gray-200">模型</span>
        <select
          v-if="providerModels.length"
          :value="modelSelectValue"
          class="w-full field"
          @change="onModelSelect(($event.target as HTMLSelectElement).value)"
        >
          <option
            v-for="m in providerModels"
            :key="m.id"
            :value="m.id"
          >
            {{ m.label }}（{{ MODEL_STRENGTH_LABELS[m.strength] }}）
          </option>
          <option value="__custom__">
            自定义模型…
          </option>
        </select>
        <input
          v-if="modelSelectValue === '__custom__'"
          v-model="form.model"
          placeholder="输入模型名，如 deepseek-v4-flash"
          class="mt-2 w-full field"
        >
        <p v-if="modelOption" class="mt-1 text-xs text-gray-400">
          强度：{{ MODEL_STRENGTH_LABELS[modelOption.strength] }}——{{ modelOption.note }}
        </p>
        <p v-else class="mt-1 text-xs text-gray-400">
          自定义模型：强度未知，保存后点“测试连接”验证能不能用。
        </p>
      </div>

      <label v-if="showReasoningEffort" class="mb-6 block">
        <span class="mb-1.5 block text-sm text-gray-700 font-medium dark:text-gray-200">推理强度</span>
        <select
          v-model="reasoningEffortInput"
          class="w-full field"
        >
          <option value="low">低——想得少，回答快</option>
          <template v-if="selectedProvider?.id === 'deepseek'">
            <option value="high">高——默认</option>
            <option value="max">最高——耗时更长</option>
          </template>
          <template v-else>
            <option value="medium">中——默认，均衡</option>
            <option value="high">高——想得多，批改更细，慢一点</option>
          </template>
        </select>
        <span class="mt-1 block text-xs text-gray-400">当前模型支持调推理强度；换到不支持的模型时这项会被忽略。</span>
      </label>

      <div class="flex flex-wrap items-center gap-3">
        <button
          class="btn-primary px-5"
          @click="onSave"
        >
          保存
        </button>
        <button
          class="btn-secondary px-5"
          :disabled="testing"
          @click="onTest"
        >
          {{ testing ? "测试中…" : "测试连接" }}
        </button>
        <span v-if="saved" class="text-sm text-green-600">已保存 ✓</span>
        <span
          v-if="testMsg"
          class="text-sm"
          :class="testOk ? 'text-green-600' : 'text-red-500'"
        >{{ testMsg }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.file-input {
  @apply block w-full text-sm text-gray-500 dark:text-gray-400;
}
.file-input::file-selector-button {
  @apply mr-3 cursor-pointer rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 font-medium transition hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700;
}
</style>
