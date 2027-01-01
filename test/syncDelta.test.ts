import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiPull, apiPush, setToken } from '../src/composables/syncClient'
import { entryKey } from '../src/utils/storage'

// 模拟服务器：按版本戳合并，记下每次 PUT 带了哪些记录
let cloud: Record<string, string>
let puts: string[][]
let gets: number
let failPutAt = 0
function reply(body: object, status = 200) {
  return {
    ok: status === 200,
    status,
    json: async () => body,
  }
}

const key = (id: string) => entryKey('progress_v1', id, 'alice')
function env(at: number, value: unknown, writer = 'w') {
  return JSON.stringify({
    __ielts: 2,
    stamp: [at, writer],
    value,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2027, 0, 1, 12))
  localStorage.clear()
  sessionStorage.clear()
  cloud = {}
  puts = []
  gets = 0
  failPutAt = 0
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    if (init.method === 'GET') {
      if (!url.includes('capabilities')) {
        gets++
        return reply({
          ok: true,
          protocolVersion: 2,
          data: { ...cloud },
        })
      }
      return reply({ ok: true, protocolVersion: 2, data: null })
    }
    const sent: Record<string, string> = JSON.parse(init.body).data
    puts.push(Object.keys(sent))
    if (puts.length === failPutAt)
      return reply({ ok: false, message: 'busy' }, 503)
    for (const [k, raw] of Object.entries(sent)) {
      if (!cloud[k] || JSON.parse(raw).stamp[0] > JSON.parse(cloud[k]).stamp[0])
        cloud[k] = raw
    }
    return reply({
      ok: true,
      protocolVersion: 2,
      data: Object.fromEntries(Object.keys(sent).map(k => [k, cloud[k]])),
      rejected: [],
    })
  })
  setToken('token', 'alice')
})
afterEach(() => {
  setToken(null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('传过的记录不再重传，只传改过的', async () => {
  const data = {
    [key('a')]: env(1, 1),
    [key('b')]: env(1, 1),
  }
  expect((await apiPush(data, 'alice')).ok).toBe(true)
  expect(puts).toEqual([
    [
      key('a'),
      key('b'),
    ],
  ])
  data[key('b')] = env(2, 2)
  await apiPush(data, 'alice')
  expect(puts[1]).toEqual([
    key('b'),
  ])
  expect(cloud[key('b')]).toBe(env(2, 2))
})

it('云端已有的记录，拉取后不再上传', async () => {
  cloud = {
    [key('a')]: env(1, 1),
  }
  await apiPull('alice')
  await apiPush({
    [key('a')]: env(1, 1),
    [key('b')]: env(1, 1),
  }, 'alice')
  expect(puts).toEqual([
    [
      key('b'),
    ],
  ])
})

it('上传失败的那一批不算传过，下次补传', async () => {
  const big = 'x'.repeat(200 * 1024)
  const data = {
    [key('a')]: env(1, big),
    [key('b')]: env(1, big),
  }
  failPutAt = 2
  expect((await apiPush(data, 'alice')).ok).toBe(false)
  expect((await apiPush(data, 'alice')).ok).toBe(true)
  expect(puts).toEqual([
    [
      key('a'),
    ],
    [
      key('b'),
    ],
    [
      key('b'),
    ],
  ])
})

it('隔 5 分钟先重新拉取：看到别的设备的更新，云端丢了的记录也补传', async () => {
  const data = {
    [key('a')]: env(1, 1),
  }
  await apiPush(data, 'alice')
  const before = gets
  cloud = {
    [key('other')]: env(5, 'from-phone'),
  } // 云端恢复成旧备份，且另一台设备写了新记录
  vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1)
  await apiPush(data, 'alice')
  expect(gets).toBe(before + 1)
  expect(cloud[key('a')]).toBe(env(1, 1))
  expect(localStorage.getItem(key('other'))).toBe(env(5, 'from-phone'))
})

it('换账号登录后不沿用旧的已传记录', async () => {
  const data = {
    [key('a')]: env(1, 1),
  }
  await apiPush(data, 'alice')
  setToken(null)
  setToken('token2', 'alice')
  cloud = {}
  await apiPush(data, 'alice')
  expect(puts.at(-1)).toEqual([
    key('a'),
  ])
})
