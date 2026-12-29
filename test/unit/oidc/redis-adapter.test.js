import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import { RedisAdapter } from '../../../src/oidc/redis-adapter.js'
import { useTestRedis } from '../../test-helpers/redis.js'

const connect = useTestRedis()
let sharedRedis

function testRedis () {
  sharedRedis ??= connect()
  return sharedRedis
}

describe('RedisAdapter#upsert and #find', () => {
  it('returns the payload it stored', async () => {
    const adapter = new RedisAdapter('Session', testRedis())

    await adapter.upsert('session-1', { accountId: 'account-1' }, 60)

    assert.deepEqual(await adapter.find('session-1'), { accountId: 'account-1' })
  })

  it('returns undefined for an id it never stored', async () => {
    const adapter = new RedisAdapter('Session', testRedis())

    assert.equal(await adapter.find('missing'), undefined)
  })

  it('keeps an instance stored without expiresIn until it is destroyed', async () => {
    const adapter = new RedisAdapter('Grant', testRedis())

    await adapter.upsert('grant-without-expiry', { accountId: 'account-1' })

    assert.equal(await testRedis().ttl('Grant:grant-without-expiry'), -1)
    await adapter.destroy('grant-without-expiry')
    assert.equal(await adapter.find('grant-without-expiry'), undefined)
  })

  it('lets Redis expire an instance after expiresIn seconds', async () => {
    const adapter = new RedisAdapter('Interaction', testRedis())

    await adapter.upsert('short-lived', { uid: 'short-lived-uid' }, 1)

    assert.deepEqual(await adapter.find('short-lived'), { uid: 'short-lived-uid' })
    await delay(1500)
    assert.equal(await adapter.find('short-lived'), undefined)
    assert.equal(await adapter.findByUid('short-lived-uid'), undefined)
  })

  it('lets Redis expire a consumable instance after expiresIn seconds', async () => {
    const adapter = new RedisAdapter('AuthorizationCode', testRedis())

    await adapter.upsert('short-lived-code', { grantId: 'short-lived-grant' }, 1)

    assert.deepEqual(await adapter.find('short-lived-code'), { grantId: 'short-lived-grant' })
    await delay(1500)
    assert.equal(await adapter.find('short-lived-code'), undefined)
  })
})

describe('RedisAdapter lookups', () => {
  it('finds an instance by its uid', async () => {
    const adapter = new RedisAdapter('Session', testRedis())

    await adapter.upsert('session-with-uid', { uid: 'uid-1', accountId: 'account-1' }, 60)

    assert.deepEqual(await adapter.findByUid('uid-1'), { uid: 'uid-1', accountId: 'account-1' })
    assert.equal(await adapter.findByUid('unknown-uid'), undefined)
  })

  it('finds an instance by its user code', async () => {
    const adapter = new RedisAdapter('DeviceCode', testRedis())

    await adapter.upsert('device-code-1', { userCode: 'ABCD-EFGH' }, 60)

    assert.deepEqual(await adapter.findByUserCode('ABCD-EFGH'), { userCode: 'ABCD-EFGH' })
    assert.equal(await adapter.findByUserCode('ZZZZ-ZZZZ'), undefined)
  })
})

describe('RedisAdapter#consume', () => {
  it('marks a consumable instance consumed and keeps its expiry', async () => {
    const adapter = new RedisAdapter('AuthorizationCode', testRedis())
    await adapter.upsert('code-1', { grantId: 'grant-consume' }, 60)
    const secondsBeforeConsume = Math.floor(Date.now() / 1000)

    await adapter.consume('code-1')

    const consumedCode = await adapter.find('code-1')
    assert.equal(consumedCode.grantId, 'grant-consume')
    assert.ok(consumedCode.consumed >= secondsBeforeConsume)
    assert.ok(await testRedis().ttl('AuthorizationCode:code-1') > 0)
  })

  it('creates nothing when the instance was never stored', async () => {
    const adapter = new RedisAdapter('RefreshToken', testRedis())

    await adapter.consume('missing-token')

    assert.equal(await testRedis().exists('RefreshToken:missing-token'), 0)
  })

  it('creates nothing when the instance has expired', async () => {
    const adapter = new RedisAdapter('RefreshToken', testRedis())
    await adapter.upsert('expired-token', { grantId: 'grant-expired' }, 1)
    await delay(1500)

    await adapter.consume('expired-token')

    assert.equal(await testRedis().exists('RefreshToken:expired-token'), 0)
  })
})

describe('RedisAdapter#revokeByGrantId', () => {
  it('destroys every instance recorded against the grant and nothing else', async () => {
    const accessTokens = new RedisAdapter('AccessToken', testRedis())
    const refreshTokens = new RedisAdapter('RefreshToken', testRedis())
    await accessTokens.upsert('access-1', { grantId: 'grant-revoked' }, 60)
    await refreshTokens.upsert('refresh-1', { grantId: 'grant-revoked' }, 120)
    await accessTokens.upsert('access-2', { grantId: 'grant-kept' }, 60)

    await accessTokens.revokeByGrantId('grant-revoked')

    assert.equal(await accessTokens.find('access-1'), undefined)
    assert.equal(await refreshTokens.find('refresh-1'), undefined)
    assert.deepEqual(await accessTokens.find('access-2'), { grantId: 'grant-kept' })
    assert.equal(await testRedis().exists('grant:grant-revoked'), 0)
  })

  it('keeps the grant record for as long as its longest-lived instance, added first', async () => {
    const accessTokens = new RedisAdapter('AccessToken', testRedis())
    const refreshTokens = new RedisAdapter('RefreshToken', testRedis())

    await refreshTokens.upsert('refresh-long-first', { grantId: 'grant-longest-first' }, 600)
    await accessTokens.upsert('access-short-second', { grantId: 'grant-longest-first' }, 60)

    assert.ok(await testRedis().ttl('grant:grant-longest-first') > 60)
  })

  it('keeps the grant record for as long as its longest-lived instance, added last', async () => {
    const accessTokens = new RedisAdapter('AccessToken', testRedis())
    const refreshTokens = new RedisAdapter('RefreshToken', testRedis())

    await accessTokens.upsert('access-short-first', { grantId: 'grant-longest-last' }, 60)
    await refreshTokens.upsert('refresh-long-second', { grantId: 'grant-longest-last' }, 600)

    assert.ok(await testRedis().ttl('grant:grant-longest-last') > 60)
  })
})
