import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

describe('auth context cache configuration', () => {
  it('holds 1000 entries when AUTH_CONTEXT_CACHE_MAX_ENTRIES is unset', async () => {
    const config = await loadConfigWithSettings({})

    assert.deepEqual(config.authContextCache, { maxEntries: 1000 })
  })

  it('holds the configured number of entries', async () => {
    const config = await loadConfigWithSettings({ AUTH_CONTEXT_CACHE_MAX_ENTRIES: '5000' })

    assert.deepEqual(config.authContextCache, { maxEntries: 5000 })
  })

  it('rejects non-positive, non-integer, and unsafe values', async () => {
    const invalidValues = ['0', '-1', '1.5', 'invalid', '9007199254740992']

    for (const value of invalidValues) {
      await assert.rejects(
        loadConfigWithSettings({ AUTH_CONTEXT_CACHE_MAX_ENTRIES: value }),
        /AUTH_CONTEXT_CACHE_MAX_ENTRIES must be a positive integer/
      )
    }
  })
})
