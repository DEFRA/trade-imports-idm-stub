import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from './load-config.js'

const clusterSettings = { USE_SINGLE_INSTANCE_CACHE: 'false' }

describe('cookie key configuration', () => {
  it('reads every comma-separated cookie key, in order', async () => {
    const config = await loadConfigWithSettings({ OIDC_COOKIE_KEYS: ' newest-key , older-key ' })

    assert.deepEqual(config.oidc.cookieKeys, ['newest-key', 'older-key'])
  })

  it('uses one fixed development key with a single Redis', async () => {
    const firstInstance = await loadConfigWithSettings({})
    const secondInstance = await loadConfigWithSettings({})

    assert.deepEqual(firstInstance.oidc.cookieKeys, ['local-development-cookie-key'])
    assert.deepEqual(secondInstance.oidc.cookieKeys, firstInstance.oidc.cookieKeys)
  })
})

describe('settings every instance must share', () => {
  it('refuses to start against a Redis cluster without SIGNING_KEY', async () => {
    await assert.rejects(
      loadConfigWithSettings({ ...clusterSettings, OIDC_COOKIE_KEYS: 'cookie-key' }),
      { message: 'SIGNING_KEY is required when USE_SINGLE_INSTANCE_CACHE is false' }
    )
  })

  it('refuses to start against a Redis cluster without OIDC_COOKIE_KEYS', async () => {
    await assert.rejects(
      loadConfigWithSettings({ ...clusterSettings, SIGNING_KEY: 'signing-key' }),
      { message: 'OIDC_COOKIE_KEYS is required when USE_SINGLE_INSTANCE_CACHE is false' }
    )
  })

  it('starts against a Redis cluster with both keys', async () => {
    const config = await loadConfigWithSettings({ ...clusterSettings, SIGNING_KEY: 'signing-key', OIDC_COOKIE_KEYS: 'cookie-key' })

    assert.equal(config.oidc.signingKey, 'signing-key')
    assert.deepEqual(config.oidc.cookieKeys, ['cookie-key'])
  })

  it('starts against a single Redis with neither key, even when NODE_ENV is production', async () => {
    const config = await loadConfigWithSettings({ NODE_ENV: 'production', USE_SINGLE_INSTANCE_CACHE: 'true' })

    assert.equal(config.oidc.signingKey, undefined)
    assert.deepEqual(config.oidc.cookieKeys, ['local-development-cookie-key'])
  })
})

describe('redis configuration', () => {
  it('chooses a single Redis without TLS outside production', async () => {
    const config = await loadConfigWithSettings({})

    assert.equal(config.redis.useSingleInstanceCache, true)
    assert.equal(config.redis.useTLS, false)
  })

  it('chooses a Redis cluster over TLS in production', async () => {
    const config = await loadConfigWithSettings({ NODE_ENV: 'production', SIGNING_KEY: 'signing-key', OIDC_COOKIE_KEYS: 'cookie-key' })

    assert.equal(config.redis.useSingleInstanceCache, false)
    assert.equal(config.redis.useTLS, true)
  })

  it('lets USE_SINGLE_INSTANCE_CACHE and REDIS_TLS override the production defaults, in any case', async () => {
    const config = await loadConfigWithSettings({
      NODE_ENV: 'production',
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
