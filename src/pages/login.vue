<script setup lang="ts">
const router = useRouter()
const { currentUser, login, register, syncEnabled } = useAuth()

// 已登录则直接回首页
if (currentUser.value)
  router.replace('/')

const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const remember = ref(true)
const loading = ref(false)
const errorMsg = ref('')

function switchMode(m: 'login' | 'register') {
  mode.value = m
  errorMsg.value = ''
}

async function onSubmit() {
  errorMsg.value = ''
  if (!username.value.trim() || !password.value) {
    errorMsg.value = '请输入用户名和密码'
    return
  }
  if (mode.value === 'register' && password.value !== confirmPassword.value) {
    errorMsg.value = '两次输入的密码不一致'
    return
  }
  loading.value = true
  try {
    const result
      = mode.value === 'login'
        ? await login(username.value, password.value, remember.value)
        : await register(username.value, password.value)
    if (result.ok)
      router.replace('/')
    else errorMsg.value = result.message || '操作失败，请重试'
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="px-4 pb-8 pt-8 sm:pt-12">
    <div class="mx-auto max-w-md">
      <div
        class="card p-6 sm:p-8"
      >
        <span
          class="grid mx-auto mb-4 h-12 w-12 place-items-center rounded-xl from-primary-500 to-indigo-600 bg-gradient-to-br text-2xl text-white shadow-md"
          aria-hidden="true"
        ><i class="i-ph-graduation-cap-fill" /></span>
        <h3
          class="mb-2 text-center text-xl text-gray-900 font-bold tracking-tight dark:text-white"
        >
          {{ mode === 'login' ? '登录我的 IELTS' : '注册我的 IELTS' }}
        </h3>
        <p class="mb-6 text-center text-sm text-gray-500 leading-6 dark:text-gray-400">
          登录后，你的学习进度和错词本会按账号单独保存。游客记录会保留；已有账号仅补入尚无的游客记录，已有记录和草稿保持各自归属。
        </p>

        <!-- tabs -->
        <ul
          class="grid grid-cols-2 mb-6 gap-1 rounded-xl bg-gray-100 p-1 text-center text-sm font-medium dark:bg-gray-900/60"
        >
          <li>
            <button
              class="w-full rounded-lg py-2 transition"
              :class="
                mode === 'login'
                  ? 'bg-white shadow-sm text-gray-900 dark:bg-gray-700 dark:text-white'
                  : 'text-gray-500 dark:text-gray-400'
              "
              @click="switchMode('login')"
            >
              登录
            </button>
          </li>
          <li>
            <button
              class="w-full rounded-lg py-2 transition"
              :class="
                mode === 'register'
                  ? 'bg-white shadow-sm text-gray-900 dark:bg-gray-700 dark:text-white'
                  : 'text-gray-500 dark:text-gray-400'
              "
              @click="switchMode('register')"
            >
              注册
            </button>
          </li>
        </ul>

        <div
          v-if="errorMsg"
          class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300"
        >
          {{ errorMsg }}
        </div>

        <form @submit.prevent="onSubmit">
          <div class="mb-4">
            <label
              for="login-username"
              class="mb-2 block text-sm text-gray-900 font-medium dark:text-white"
            >用户名</label>
            <input
              id="login-username"
              v-model="username"
              type="text"
              autocomplete="username"
              minlength="2"
              maxlength="20"
              placeholder="2-20 位字母、数字、下划线或中文"
              class="block w-full field py-2.5"
            >
          </div>
          <div class="mb-4">
            <label
              for="login-password"
              class="mb-2 block text-sm text-gray-900 font-medium dark:text-white"
            >密码</label>
            <input
              id="login-password"
              v-model="password"
              type="password"
              :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
              :minlength="mode === 'register' ? 8 : 4"
              :placeholder="mode === 'register' ? '至少 8 个字符，最多 72 字节' : '至少 4 位'"
              class="block w-full field py-2.5"
            >
          </div>
          <div v-if="mode === 'register'" class="mb-4">
            <label
              for="login-confirm-password"
              class="mb-2 block text-sm text-gray-900 font-medium dark:text-white"
            >确认密码</label>
            <input
              id="login-confirm-password"
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              placeholder="再输入一次密码"
              class="block w-full field py-2.5"
            >
          </div>
          <div v-if="mode === 'login'" class="mb-4 flex items-center">
            <input
              id="remember-me"
              v-model="remember"
              type="checkbox"
              class="h-4 w-4 border-gray-300 rounded bg-gray-100 text-blue-600 dark:border-gray-600 dark:bg-gray-700 focus:ring-blue-500 dark:focus:ring-blue-600"
            >
            <label
              for="remember-me"
              class="ml-2 text-sm text-gray-600 dark:text-gray-400"
            >记住我（下次自动登录）</label>
          </div>
          <button
            type="submit"
            :disabled="loading"
            class="w-full btn-primary py-2.5"
          >
            {{
              loading ? '请稍候…' : mode === 'login' ? '登 录' : '注册并登录'
            }}
          </button>
        </form>

        <p
          v-if="syncEnabled"
          class="mt-4 text-center text-xs text-green-600 dark:text-green-400"
        >
          <i class="i-ph-cloud-check-duotone mr-0.5 inline-block align-[-2px] text-sm" aria-hidden="true" />
          已开启云同步：首次使用请先注册（可用原来的用户名），本机数据会自动上传到云端
        </p>
        <p class="mt-6 text-center text-xs text-gray-400">
          不登录也可以游客身份使用，数据只保存在本浏览器
        </p>
      </div>
    </div>
  </div>
</template>
