import settingState from '@/store/setting/state'
import { updateSetting } from '@/core/common'
import { findSyncGistId, GIST_DESCRIPTION } from '@/core/sync/gistPayload'

const API_ROOT = 'https://api.github.com'
const USER_AGENT = 'LX-Music-Mobile'

const getCustomApiRoot = () => settingState.setting['sync.gist.apiRoot']?.trim().replace(/\/+$/, '') || ''

/** 自定义加速源优先，失败降级直连 */
const getApiRoots = () => {
  const custom = getCustomApiRoot()
  return custom && custom !== API_ROOT ? [custom, API_ROOT] : [API_ROOT]
}

const getProxyPrefix = () => {
  const custom = getCustomApiRoot()
  return custom.endsWith(API_ROOT) ? custom.slice(0, -API_ROOT.length) : ''
}

interface GistResponse {
  id: string
  description?: string | null
  updated_at?: string
  files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>
}

const normalizeGistId = (id: string) => id.trim().replace(/[?#].*$/, '').replace(/^.*\//, '')

const request = async <T>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: object): Promise<T> => {
  const token = settingState.setting['sync.gist.token']?.trim()
  if (!token) throw new Error('请先填写 GitHub Token')
  let lastError: unknown
  for (const root of getApiRoots()) {
    try {
      const response = await fetch(root + path, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': USER_AGENT,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      let result: any = null
      try {
        result = await response.json()
      } catch {}
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) throw new Error('Token 无效或缺少 gist 权限')
        throw new Error(result?.message || '请求失败 (' + response.status + ')')
      }
      return result as T
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

export const testGistConnection = async () => {
  await request('/gists?per_page=1', 'GET')
}

/** 本机记录的 ID；没有时从账号里找回旧 gist 并记住，返回 '' 表示还没有 gist。 */
export const resolveGistId = async (): Promise<string> => {
  const savedId = normalizeGistId(settingState.setting['sync.gist.id'] || '')
  if (savedId) return savedId
  const foundId = findSyncGistId(await request<GistResponse[]>('/gists?per_page=100', 'GET'))
  if (foundId) updateSetting({ 'sync.gist.id': foundId })
  return foundId
}

/** 没有可用 Gist ID 时先找回旧 gist，找不到才自动创建私有 Gist，并把 ID 存回设置。 */
export const writeGistFiles = async (files: Record<string, string>) => {
  const filesPayload = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [name, { content }])
  )
  let id = await resolveGistId()
  const gist = id
    ? await request<GistResponse>('/gists/' + encodeURIComponent(id), 'PATCH', { files: filesPayload })
    : await request<GistResponse>('/gists', 'POST', {
        description: GIST_DESCRIPTION,
        public: false,
        files: filesPayload,
      })
  if (!id && gist.id) {
    id = gist.id
    updateSetting({ 'sync.gist.id': id })
  }
}

export const readGistFiles = async (names: string[]): Promise<Record<string, string | null> | null> => {
  const id = await resolveGistId()
  if (!id) return null
  const gist = await request<GistResponse>('/gists/' + encodeURIComponent(id), 'GET')
  const token = settingState.setting['sync.gist.token']?.trim() ?? ''
  const result: Record<string, string | null> = {}
  for (const name of names) {
    const file = gist.files?.[name]
    if (!file) {
      result[name] = null
      continue
    }
    let content = file.content ?? ''
    if (file.truncated && file.raw_url) {
      const prefix = getProxyPrefix()
      const urls = prefix ? [prefix + file.raw_url, file.raw_url] : [file.raw_url]
      let text: string | null = null
      let lastError: unknown
      for (const url of urls) {
        try {
          const response = await fetch(url, {
            headers: { Authorization: 'Bearer ' + token, 'User-Agent': USER_AGENT },
          })
          if (!response.ok) throw new Error('读取 Gist 文件失败 (' + response.status + ')')
          text = await response.text()
          break
        } catch (err) {
          lastError = err
        }
      }
      if (text === null) throw lastError
      content = text
    }
    result[name] = content
  }
  return result
}
