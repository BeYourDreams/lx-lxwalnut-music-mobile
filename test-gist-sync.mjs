import assert from 'node:assert/strict'
import {
  buildGistPayload,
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
console.log('gist payload ok')
