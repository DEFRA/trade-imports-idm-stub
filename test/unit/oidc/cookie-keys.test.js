import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

process.env.OIDC_COOKIE_KEYS = 'newest-key,older-key'

const { default: provider } = await import('../../../src/oidc/oidc-setup.js')

describe('oidc-provider cookie keys', () => {
  it('gives oidc-provider the configured cookie keys, newest first', () => {
    assert.deepEqual(provider.keys, ['newest-key', 'older-key'])
  })
})
