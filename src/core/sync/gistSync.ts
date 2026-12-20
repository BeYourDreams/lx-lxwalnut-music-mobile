import { overwriteListFull } from '@/core/list'
import { overwriteUserApis } from '@/core/userApi'
import { updateSetting } from '@/core/common'
import settingState from '@/store/setting/state'
import { confirmDialog, toast } from '@/utils/tools'
import { log } from '@/utils/log'
import { readGistFiles, writeGistFiles } from '@/utils/gist'
import {
  buildGistPayload,
  readGistEnvelope,
  GIST_CONFIG_FILE,
  GIST_LISTS_FILE,
  normalizeGistInterval,
  resolveGistSyncAction,
} from './gistPayload'
import { filterSensitiveSettingsForSync, getAllDataForSync } from './syncHelpers'

type GistKind = 'config' | 'lists'
type SyncedAtKey = 'sync.gist.configSyncedAt' | 'sync.gist.listsSyncedAt'

const GIST_FILES: Record<GistKind, string> = {
  config: GIST_CONFIG_FILE,
  lists: GIST_LISTS_FILE,
}
const SYNCED_AT_KEYS: Record<GistKind, SyncedAtKey> = {
  config: 'sync.gist.configSyncedAt',
  lists: 'sync.gist.listsSyncedAt',
}
const KIND_NAMES: Record<GistKind, string> = { config: '设置与音源', lists: '歌单' }

let isSyncing = false
let timer: ReturnType<typeof setInterval> | null = null
let inited = false

const checkConfigured = () => {
  if (!settingState.setting['sync.gist.enable'] || !settingState.setting['sync.gist.token']?.trim()) {
    toast('请先启用并填写 GitHub Token')
    return false
  }
  return true
}

const getLocalData = async (kind: GistKind) => {
  const local = await getAllDataForSync()
  if (kind === 'config') {
    return { settings: filterSensitiveSettingsForSync(local.settings), userApis: local.userApis }
  }
  return local.lists
}

const isValidData = (kind: GistKind, data: any): boolean => kind === 'config'
  ? !!data && typeof data.settings === 'object' && Array.isArray(data.userApis?.list)
  : !!data && Array.isArray(data.defaultList) && Array.isArray(data.userList)

const applyData = async (kind: GistKind, data: any) => {
  if (kind === 'config') {
    updateSetting(filterSensitiveSettingsForSync(data.settings))
    await overwriteUserApis(data.userApis)
  } else {
    await overwriteListFull(data)
  }
}

const uploadData = async (kind: GistKind, data: unknown) => {
  const payload = buildGistPayload(data)
  await writeGistFiles({ [GIST_FILES[kind]]: JSON.stringify(payload) })
  updateSetting({ [SYNCED_AT_KEYS[kind]]: payload.lastModified } as Partial<LX.AppSetting>)
}

export async function manualGistUpload(kind: GistKind) {
  if (isSyncing) {
    toast('正在同步中，请稍后...')
    return
  }
  if (!checkConfigured()) return
  const confirmed = await confirmDialog({
    title: '上传到 Gist',
    message: '将用本地的' + KIND_NAMES[kind] + '覆盖 Gist 中的对应文件，确定继续吗？',
    confirmButtonText: '上传',
  })
  if (!confirmed) return

  toast('开始上传...')
  try {
    await uploadData(kind, await getLocalData(kind))
    toast('上传成功！')
  } catch (error: any) {
    log.error('[Gist Upload] Failed: ' + (error.stack ?? error.message))
    toast('上传失败: ' + error.message, 'long')
  }
}

export async function manualGistDownload(kind: GistKind) {
  if (isSyncing) {
    toast('正在同步中，请稍后...')
    return
  }
  if (!checkConfigured()) return
  const confirmed = await confirmDialog({
    title: '从 Gist 下载',
    message: '将用 Gist 中的' + KIND_NAMES[kind] + '覆盖本地数据，确定继续吗？',
    confirmButtonText: '下载',
  })
  if (!confirmed) return

  toast('开始下载...')
  try {
    const files = await readGistFiles([GIST_FILES[kind]])
    const envelope = readGistEnvelope<any>(files?.[GIST_FILES[kind]])
    if (!envelope || !isValidData(kind, envelope.data)) {
      throw new Error('Gist 中没有有效的' + KIND_NAMES[kind] + '数据')
    }
    await applyData(kind, envelope.data)
    updateSetting({ [SYNCED_AT_KEYS[kind]]: envelope.lastModified } as Partial<LX.AppSetting>)
    toast('下载成功！')
  } catch (error: any) {
    log.error('[Gist Download] Failed: ' + (error.stack ?? error.message))
    toast('下载失败: ' + error.message, 'long')
  }
}

/** 自动同步：远端时间戳比上次同步新则下载，否则上传本地差异。静默执行，错误只写日志。 */
export async function autoSyncGist() {
  const setting = settingState.setting
  if (!setting['sync.gist.enable'] || !setting['sync.gist.token']?.trim()) return
  const autoUpload = setting['sync.gist.autoUpload']
  const autoDownload = setting['sync.gist.autoDownload']
  if (!autoUpload && !autoDownload) return
  if (isSyncing) return

  isSyncing = true
  const cursors: Partial<LX.AppSetting> = {}
  try {
    const files = (await readGistFiles([GIST_CONFIG_FILE, GIST_LISTS_FILE])) ?? {}
    const uploads: Record<string, string> = {}
    for (const kind of ['config', 'lists'] as const) {
      const rawEnvelope = readGistEnvelope(files[GIST_FILES[kind]])
      const envelope = rawEnvelope && isValidData(kind, rawEnvelope.data) ? rawEnvelope : null
      const syncedAt = settingState.setting[SYNCED_AT_KEYS[kind]] ?? 0
      const localData = await getLocalData(kind)
      const action = resolveGistSyncAction(envelope, syncedAt, localData)
      if (action === 'download' && autoDownload) {
        await applyData(kind, envelope!.data)
        cursors[SYNCED_AT_KEYS[kind]] = envelope!.lastModified
      } else if (action === 'upload' && autoUpload) {
        const payload = buildGistPayload(localData)
        uploads[GIST_FILES[kind]] = JSON.stringify(payload)
        cursors[SYNCED_AT_KEYS[kind]] = payload.lastModified
      }
    }
    if (Object.keys(uploads).length) await writeGistFiles(uploads)
  } catch (error: any) {
    log.error('[Gist Auto Sync] Failed: ' + (error.stack ?? error.message))
  } finally {
    if (Object.keys(cursors).length) updateSetting(cursors)
    isSyncing = false
  }
}

export const restartGistAutoSync = () => {
  if (timer) clearInterval(timer)
  timer = null
  const setting = settingState.setting
  if (!setting['sync.gist.enable'] || !setting['sync.gist.token']?.trim()) return
  if (!setting['sync.gist.autoUpload'] && !setting['sync.gist.autoDownload']) return
  timer = setInterval(() => { void autoSyncGist() }, normalizeGistInterval(setting['sync.gist.interval']) * 60_000)
}

export const initGistAutoSync = () => {
  if (inited) return
  inited = true
  global.state_event.on('configUpdated', keys => {
    if (keys.some(key => key.startsWith('sync.gist.'))) restartGistAutoSync()
  })
  restartGistAutoSync()
  void autoSyncGist()
}
