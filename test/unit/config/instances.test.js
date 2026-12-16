import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

describe('cookie key configuration', () => {
  it('reads every comma-separated cookie key, in order', async () => {
    const config = await loadConfigWithSettings({ OIDC_COOKIE_KEYS: ' newest-key , older-key ' })

    assert.deepEqual(config.oidc.cookieKeys, ['newest-key', 'older-key'])
  })

  it('refuses to start in production without cookie keys', async () => {
    await assert.rejects(
      loadConfigWithSettings({ NODE_ENV: 'production' }),
      /OIDC_COOKIE_KEYS is required when NODE_ENV is production/
    )
  })

  it('uses one fixed development key outside production', async () => {
    const firstInstance = await loadConfigWithSettings({})
    const secondInstance = await loadConfigWithSettings({})

    assert.deepEqual(firstInstance.oidc.cookieKeys, ['local-development-cookie-key'])
    assert.deepEqual(secondInstance.oidc.cookieKeys, firstInstance.oidc.cookieKeys)
  })
})

describe('redis configuration', () => {
  it('connects to one Redis without TLS outside production', async () => {
    const config = await loadConfigWithSettings({})

    assert.equal(config.redis.useSingleInstanceCache, true)
    assert.equal(config.redis.useTLS, false)
  })

  it('connects to a Redis cluster over TLS in production', async () => {
    const config = await loadConfigWithSettings({ NODE_ENV: 'production', OIDC_COOKIE_KEYS: 'key' })

    assert.equal(config.redis.useSingleInstanceCache, false)
    assert.equal(config.redis.useTLS, true)
  })

  it('lets the Redis mode and TLS be set either way', async () => {
    const config = await loadConfigWithSettings({
      NODE_ENV: 'production',
      OIDC_COOKIE_KEYS: 'key',
      USE_SINGLE_INSTANCE_CACHE: 'TRUE',
      REDIS_TLS: 'false'
    })

    assert.equal(config.redis.useSingleInstanceCache, true)
    assert.equal(config.redis.useTLS, false)
  })

  it('refuses a Redis setting that is not true or false', async () => {
    await assert.rejects(loadConfigWithSettings({ REDIS_TLS: 'yes' }), /REDIS_TLS must be true or false/)
  })
})
