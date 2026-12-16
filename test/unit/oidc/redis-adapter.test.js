import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import { RedisAdapter } from '../../../src/oidc/redis-adapter.js'
import { connectToRedis, startRedis } from '../../support/redis.js'

let redisServer
let redis

before(async () => {
  redisServer = await startRedis()
  redis = connectToRedis(redisServer)
})

after(async () => {
  await redis.quit()
  await redisServer.stop()
})

describe('RedisAdapter#upsert and #find', () => {
  it('returns the payload it stored', async () => {
    const adapter = new RedisAdapter('Session', redis)

    await adapter.upsert('session-1', { accountId: 'account-1' }, 60)

    assert.deepEqual(await adapter.find('session-1'), { accountId: 'account-1' })
  })

  it('returns undefined for an id it never stored', async () => {
    const adapter = new RedisAdapter('Session', redis)

    assert.equal(await adapter.find('missing'), undefined)
  })

  it('keeps an instance stored without expiresIn until it is destroyed', async () => {
    const adapter = new RedisAdapter('Grant', redis)

    await adapter.upsert('grant-without-expiry', { accountId: 'account-1' })

    assert.equal(await redis.ttl('Grant:grant-without-expiry'), -1)
    await adapter.destroy('grant-without-expiry')
    assert.equal(await adapter.find('grant-without-expiry'), undefined)
  })

  it('lets Redis expire an instance after expiresIn seconds', async () => {
    const adapter = new RedisAdapter('Interaction', redis)

    await adapter.upsert('short-lived', { uid: 'short-lived-uid' }, 1)

    assert.deepEqual(await adapter.find('short-lived'), { uid: 'short-lived-uid' })
    await delay(1500)
    assert.equal(await adapter.find('short-lived'), undefined)
    assert.equal(await adapter.findByUid('short-lived-uid'), undefined)
  })

  it('lets Redis expire a consumable instance after expiresIn seconds', async () => {
    const adapter = new RedisAdapter('AuthorizationCode', redis)

    await adapter.upsert('short-lived-code', { grantId: 'short-lived-grant' }, 1)

    assert.deepEqual(await adapter.find('short-lived-code'), { grantId: 'short-lived-grant' })
    await delay(1500)
    assert.equal(await adapter.find('short-lived-code'), undefined)
  })
})

describe('RedisAdapter lookups', () => {
  it('finds an instance by its uid', async () => {
    const adapter = new RedisAdapter('Session', redis)

    await adapter.upsert('session-with-uid', { uid: 'uid-1', accountId: 'account-1' }, 60)

    assert.deepEqual(await adapter.findByUid('uid-1'), { uid: 'uid-1', accountId: 'account-1' })
    assert.equal(await adapter.findByUid('unknown-uid'), undefined)
  })

  it('finds an instance by its user code', async () => {
    const adapter = new RedisAdapter('DeviceCode', redis)

    await adapter.upsert('device-code-1', { userCode: 'ABCD-EFGH' }, 60)

    assert.deepEqual(await adapter.findByUserCode('ABCD-EFGH'), { userCode: 'ABCD-EFGH' })
    assert.equal(await adapter.findByUserCode('ZZZZ-ZZZZ'), undefined)
  })
})

describe('RedisAdapter#consume', () => {
  it('marks a consumable instance consumed and keeps its expiry', async () => {
    const adapter = new RedisAdapter('AuthorizationCode', redis)
    await adapter.upsert('code-1', { grantId: 'grant-consume' }, 60)
    const before = Math.floor(Date.now() / 1000)

    await adapter.consume('code-1')

    const consumedCode = await adapter.find('code-1')
    assert.equal(consumedCode.grantId, 'grant-consume')
    assert.ok(consumedCode.consumed >= before)
    assert.ok(await redis.ttl('AuthorizationCode:code-1') > 0)
  })

  it('creates nothing when the instance was never stored', async () => {
    const adapter = new RedisAdapter('RefreshToken', redis)

    await adapter.consume('missing-token')

    assert.equal(await redis.exists('RefreshToken:missing-token'), 0)
  })

  it('creates nothing when the instance has expired', async () => {
    const adapter = new RedisAdapter('RefreshToken', redis)
    await adapter.upsert('expired-token', { grantId: 'grant-expired' }, 1)
    await delay(1500)

    await adapter.consume('expired-token')

    assert.equal(await redis.exists('RefreshToken:expired-token'), 0)
  })
})

describe('RedisAdapter#revokeByGrantId', () => {
  it('destroys every instance recorded against the grant and nothing else', async () => {
    const accessTokens = new RedisAdapter('AccessToken', redis)
    const refreshTokens = new RedisAdapter('RefreshToken', redis)
    await accessTokens.upsert('access-1', { grantId: 'grant-revoked' }, 60)
    await refreshTokens.upsert('refresh-1', { grantId: 'grant-revoked' }, 120)
    await accessTokens.upsert('access-2', { grantId: 'grant-kept' }, 60)

    await accessTokens.revokeByGrantId('grant-revoked')

    assert.equal(await accessTokens.find('access-1'), undefined)
    assert.equal(await refreshTokens.find('refresh-1'), undefined)
    assert.deepEqual(await accessTokens.find('access-2'), { grantId: 'grant-kept' })
    assert.equal(await redis.exists('grant:grant-revoked'), 0)
  })

  it('keeps the grant record for as long as its longest-lived instance', async () => {
    const accessTokens = new RedisAdapter('AccessToken', redis)
    const refreshTokens = new RedisAdapter('RefreshToken', redis)

    await refreshTokens.upsert('refresh-long', { grantId: 'grant-ttl' }, 600)
    await accessTokens.upsert('access-short', { grantId: 'grant-ttl' }, 60)

    assert.ok(await redis.ttl('grant:grant-ttl') > 60)
  })
})
