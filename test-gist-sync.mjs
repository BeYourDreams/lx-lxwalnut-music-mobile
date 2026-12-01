import assert from 'node:assert/strict'
import { buildGistPayload, readGistPayload, GIST_CONFIG_FILE, GIST_LISTS_FILE } from './src/core/sync/gistPayload.ts'

const payload = buildGistPayload({ list: [1, 2] })
assert.equal(readGistPayload(JSON.stringify(payload)).list.length, 2)
assert.equal(readGistPayload('not json'), null)
assert.equal(readGistPayload(null), null)
assert.equal(readGistPayload(JSON.stringify({ version: '1' })), null)
assert.notEqual(GIST_CONFIG_FILE, GIST_LISTS_FILE)
console.log('gist payload ok')
