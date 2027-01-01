import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const PENDING = 'myielts_sync_pending_push:alice'
const fetchMock = vi.fn()
let sync: ReturnType<typeof import('../src/composables/useSync')['useSync']>
let auth: ReturnType<typeof import('../src/composables/useAuth')['useAuth']>

function succeed() {
  fetchMock.mockImplementation(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, protocolVersion: 2, data: {} }),
  }))
}
function failWith(status: number) {
  fetchMock.mockImplementation(async () => ({
    ok: false,
    status,
    json: async () => ({ ok: false, message: '服务异常' }),
  }))
}
const offline = () => fetchMock.mockRejectedValue(new TypeError('offline'))
const calls = () => fetchMock.mock.calls.length
function puts() {
  return fetchMock.mock.calls.filter(([, init]: any) => init?.method === 'PUT').length
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  const { setToken } = await import('../src/composables/syncClient')
  auth = (await import('../src/composables/useAuth')).useAuth()
  auth.currentUser.value = 'alice'
  setToken('token', 'alice')
  sync = (await import('../src/composables/useSync')).useSync()
})
afterEach(() => {
  auth.currentUser.value = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('上传失败后按 30 秒、2 分钟、10 分钟重试，之后每 10 分钟一次', async () => {
  offline()
  expect(await sync.pushNow()).toBe(false)
  expect(sync.errorMsg.value).toBe('无法连接同步服务器，稍后会自动重试')
  for (const delay of [30_000, 120_000, 600_000, 600_000]) {
    const before = calls()
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(calls()).toBe(before)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls()).toBe(before + 1)
  }
})

it('重试成功后清掉待上传标记并停止重试，下次失败重新从 30 秒开始', async () => {
  offline()
  await sync.pushNow()
  await vi.advanceTimersByTimeAsync(30_000)
  succeed()
  await vi.advanceTimersByTimeAsync(120_000)
  expect(puts()).toBe(1)
  expect(localStorage.getItem(PENDING)).toBeNull()
  expect(sync.status.value).toBe('ok')
  const done = calls()
  await vi.advanceTimersByTimeAsync(1_800_000)
  expect(calls()).toBe(done)

  offline()
  await sync.pushNow()
  const before = calls()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(calls()).toBe(before + 1)
})

it('拉取失败也会重试，成功后补推待上传记录', async () => {
  localStorage.setItem(PENDING, '1')
  failWith(503)
  expect(await sync.pullNow()).toBe(false)
  succeed()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(puts()).toBe(0)
  await vi.advanceTimersByTimeAsync(8_000)
  expect(puts()).toBe(1)
  expect(localStorage.getItem(PENDING)).toBeNull()
})

it.each([400, 401, 426])('状态 %i 重试也没用，不自动重试', async (status) => {
  failWith(status)
  await sync.pushNow()
  expect(sync.errorMsg.value).toBe('服务异常')
  const before = calls()
  await vi.advanceTimersByTimeAsync(1_800_000)
  expect(calls()).toBe(before)
})

it('切换账号后取消旧账号的重试', async () => {
  offline()
  await sync.pushNow()
  auth.currentUser.value = 'bob'
  const before = calls()
  await vi.advanceTimersByTimeAsync(1_800_000)
  expect(calls()).toBe(before)
})
