import settingState from '@/store/setting/state'
import { updateSetting } from '@/core/common'

const API_ROOT = 'https://api.github.com'
const USER_AGENT = 'LX-Music-Mobile'

interface GistResponse {
  id: string
  files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>
}

const normalizeGistId = (id: string) => id.trim().replace(/[?#].*$/, '').replace(/^.*\//, '')

const request = async <T>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: object): Promise<T> => {
  const token = settingState.setting['sync.gist.token']?.trim()
  if (!token) throw new Error('请先填写 GitHub Token')
  const response = await fetch(API_ROOT + path, {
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
}

export const testGistConnection = async () => {
  await request('/gists?per_page=1', 'GET')
}

/** 没有配置 Gist ID 时自动创建私有 Gist，并把 ID 存回设置。 */
export const writeGistFiles = async (files: Record<string, string>) => {
  const filesPayload = Object.fromEntries(
    Object.entries(files).map(([name, content]) => [name, { content }])
  )
  let id = normalizeGistId(settingState.setting['sync.gist.id'] || '')
  const gist = id
    ? await request<GistResponse>('/gists/' + encodeURIComponent(id), 'PATCH', { files: filesPayload })
    : await request<GistResponse>('/gists', 'POST', {
        description: 'LX Music Mobile sync',
        public: false,
        files: filesPayload,
      })
  if (!id && gist.id) {
    id = gist.id
    updateSetting({ 'sync.gist.id': id })
  }
}

export const readGistFiles = async (names: string[]): Promise<Record<string, string | null>> => {
  const id = normalizeGistId(settingState.setting['sync.gist.id'] || '')
  if (!id) throw new Error('请先填写 Gist ID，或先上传一次自动创建')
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
      const response = await fetch(file.raw_url, {
        headers: { Authorization: 'Bearer ' + token, 'User-Agent': USER_AGENT },
      })
      if (!response.ok) throw new Error('读取 Gist 文件失败 (' + response.status + ')')
      content = await response.text()
    }
    result[name] = content
  }
  return result
}
