import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

const lifetimeSettingNames = [
  'SESSION_TTL_SECONDS',
  'ID_TOKEN_TTL_SECONDS',
  'ACCESS_TOKEN_TTL_SECONDS',
  'REFRESH_TOKEN_TTL_SECONDS',
  'REFRESH_TOKEN_ROLLING_TTL_SECONDS'
]

describe('OIDC client configuration', () => {
  it('refuses to start when OIDC_CLIENTS is not JSON, naming the setting', async () => {
    await assert.rejects(
      loadConfigWithSettings({ OIDC_CLIENTS: '[{"client_id":' }),
      (error) => error.message === 'OIDC_CLIENTS must be a JSON array of clients' && error.cause instanceof SyntaxError
    )
  })

  it('refuses to start when OIDC_CLIENTS is JSON but not an array, naming the setting', async () => {
    await assert.rejects(
      loadConfigWithSettings({ OIDC_CLIENTS: '{"client_id":"foo","client_secret":"bar"}' }),
      { message: 'OIDC_CLIENTS must be a JSON array of clients' }
    )
  })
})

describe('OIDC lifetime configuration', () => {
  it('uses the configured lifetimes', async () => {
    const config = await loadConfigWithSettings(Object.fromEntries(lifetimeSettingNames.map((name, index) => [name, String(100 + index)])))

    assert.deepEqual(config.oidc.ttl, {
      sessionSeconds: 100,
      idTokenSeconds: 101,
      accessTokenSeconds: 102,
      refreshTokenSeconds: 103,
      refreshTokenRollingSeconds: 104
    })
  })

  it('refuses to start when a lifetime is not a positive whole number of seconds', async () => {
    for (const name of lifetimeSettingNames) {
      for (const value of ['abc', '30m', '0', '-1', '1.5']) {
        await assert.rejects(loadConfigWithSettings({ [name]: value }), { message: `${name} must be a positive integer` })
      }
    }
  })
})
