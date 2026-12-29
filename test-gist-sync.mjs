import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  buildGistPayload,
  findSyncGistId,
  GIST_DESCRIPTION,
  readGistPayload,
  readGistEnvelope,
  resolveGistSyncAction,
  normalizeGistInterval,
  GIST_CONFIG_FILE,
  GIST_LISTS_FILE,
  GIST_DEFAULT_INTERVAL,
  GIST_MIN_INTERVAL,
} from './src/core/sync/gistPayload.ts'

const payload = buildGistPayload({ list: [1, 2] })
assert.equal(readGistPayload(JSON.stringify(payload)).list.length, 2)
assert.equal(readGistPayload('not json'), null)
assert.equal(readGistPayload(null), null)
assert.equal(readGistPayload(JSON.stringify({ version: '1' })), null)
assert.notEqual(GIST_CONFIG_FILE, GIST_LISTS_FILE)

assert.equal(GIST_DEFAULT_INTERVAL, 30)
assert.equal(GIST_MIN_INTERVAL, 10)
assert.equal(normalizeGistInterval(30), 30)
assert.equal(normalizeGistInterval(5), 10)
assert.equal(normalizeGistInterval(75.9), 75)
assert.equal(normalizeGistInterval(NaN), 30)

const envelope = readGistEnvelope(JSON.stringify(payload))
assert.equal(resolveGistSyncAction(envelope, 0, { list: [1, 2] }), 'download')
assert.equal(resolveGistSyncAction(envelope, payload.lastModified, { list: [1, 2] }), 'skip')
assert.equal(resolveGistSyncAction(envelope, payload.lastModified, { list: [3] }), 'upload')
assert.equal(resolveGistSyncAction(null, 0, { list: [1] }), 'upload')

// Gist ID 属于本机配置：上传时不写入 payload，下载时也不能覆盖本地 ID
const helper = fs.readFileSync(new URL('./src/core/sync/syncHelpers.ts', import.meta.url), 'utf8')
const excludedKeys = helper.slice(
  helper.indexOf('SENSITIVE_SETTING_KEYS'),
  helper.indexOf('filterSensitiveSettingsForSync')
)
assert.ok(excludedKeys.includes("'sync.gist.id'"), 'Gist ID 未从同步设置中排除')
const gistSync = fs.readFileSync(new URL('./src/core/sync/gistSync.ts', import.meta.url), 'utf8')
assert.ok(gistSync.includes('updateSetting(filterSensitiveSettingsForSync(data.settings))'), '下载设置时未过滤本地配置')
assert.ok(gistSync.includes("action === 'download' && autoDownload"), '自动下载开关未生效')
assert.ok(gistSync.includes("action === 'upload' && autoUpload"), '自动上传开关未生效')
const defaultSetting = fs.readFileSync(new URL('./src/config/defaultSetting.ts', import.meta.url), 'utf8')
assert.ok(defaultSetting.includes("'sync.gist.autoUpload': true"), '缺少自动上传默认值')
assert.ok(defaultSetting.includes("'sync.gist.autoDownload': true"), '缺少自动下载默认值')

// ID 被清空后可从账号里找回本应用的 gist，忽略无关 gist，并取最近更新的
const oldGist = { id: 'old', description: GIST_DESCRIPTION, files: { [GIST_CONFIG_FILE]: {} }, updated_at: '2024-01-01' }
const newGist = { id: 'new', description: GIST_DESCRIPTION, files: { [GIST_LISTS_FILE]: {} }, updated_at: '2025-01-01' }
assert.equal(findSyncGistId([]), '')
assert.equal(findSyncGistId([oldGist]), 'old')
assert.equal(findSyncGistId([oldGist, newGist]), 'new')
assert.equal(findSyncGistId([{ ...newGist, description: 'other' }]), '')
assert.equal(findSyncGistId([{ ...newGist, files: {} }]), '')
const gistUtil = fs.readFileSync(new URL('./src/utils/gist.ts', import.meta.url), 'utf8')
assert.equal((gistUtil.match(/await resolveGistId\(\)/g) || []).length, 2, '读写 Gist 都应先解析 ID')
assert.equal((gistUtil.match(/normalizeGistId\(settingState/g) || []).length, 1, 'ID 读取应集中在 resolveGistId')
assert.ok(!/\['sync\.gist\.id'\]/.test(gistSync), '同步逻辑不应依赖已保存的 Gist ID')
assert.ok(defaultSetting.includes("'sync.gist.apiRoot': ''"), '缺少 Gist 加速源默认值')
assert.ok(excludedKeys.includes("'sync.gist.apiRoot'"), '加速源属于本机配置，不应同步')
assert.ok(excludedKeys.includes("'sync.gist.autoUpload'"), '自动上传勾选属于本机配置，不应同步')
assert.ok(excludedKeys.includes("'sync.gist.autoDownload'"), '自动下载勾选属于本机配置，不应同步')
assert.ok(gistUtil.includes('getApiRoots()'), 'Gist 请求未走加速源降级逻辑')
assert.ok(gistUtil.includes('getProxyPrefix()'), 'truncated raw_url 未走加速源降级逻辑')
console.log('gist payload ok')
