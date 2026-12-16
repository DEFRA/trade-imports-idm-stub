import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

const cacheSettingNames = [
  'ACCOUNT_CACHE_MAX_ENTRIES',
  'ACCOUNT_CACHE_TTL_MS',
  'AUTH_CONTEXT_CACHE_MAX_ENTRIES'
]

describe('cache configuration', () => {
  it('uses the default capacity and TTL values when settings are unset', async () => {
    const config = await loadConfigWithSettings({})

    assert.deepEqual(config.accountCache, {
      maxEntries: 1000,
      ttlMs: 30_000
    })
    assert.deepEqual(config.authContextCache, {
      maxEntries: 1000
    })
  })

  it('uses configured positive integer capacity and TTL values', async () => {
    const config = await loadConfigWithSettings({
      ACCOUNT_CACHE_MAX_ENTRIES: '2500',
      ACCOUNT_CACHE_TTL_MS: '90000',
      AUTH_CONTEXT_CACHE_MAX_ENTRIES: '5000'
    })

    assert.deepEqual(config.accountCache, {
      maxEntries: 2500,
      ttlMs: 90_000
    })
    assert.deepEqual(config.authContextCache, {
      maxEntries: 5000
    })
  })

  it('rejects non-positive, non-integer, and unsafe values for every cache setting', async () => {
    const invalidValues = ['0', '-1', '1.5', 'invalid', '9007199254740992']

    for (const name of cacheSettingNames) {
      for (const value of invalidValues) {
        await assert.rejects(
          loadConfigWithSettings({ [name]: value }),
          new RegExp(`${name} must be a positive integer`)
        )
      }
    }
  })
})
