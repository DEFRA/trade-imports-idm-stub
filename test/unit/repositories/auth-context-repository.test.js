import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import { createCache } from '../../../src/cache/cache.js'
import config from '../../../src/config/index.js'
import { createAuthContextRepository } from '../../../src/repositories/auth-context-repository.js'
import { connectToRedis, startRedis } from '../../support/redis.js'

let redisServer
const redisClients = []

before(async () => {
  redisServer = await startRedis()
})

after(async () => {
  await Promise.all(redisClients.map((client) => client.quit()))
  await redisServer.stop()
})

function createTestRepository ({ cache = createCache({ maxEntries: 10 }), ttlSeconds = 60 } = {}) {
  const redis = connectToRedis(redisServer)
  redisClients.push(redis)
  const repository = createAuthContextRepository({ getRedisClient: () => redis, cache, ttlSeconds })
  return { repository, redis }
}

describe('auth context repository', () => {
  it('returns the serviceId and relationshipId saved for a grant', async () => {
    const { repository } = createTestRepository()

    await repository.save('grant-1', { serviceId: 'service-1', relationshipId: 'relationship-1' })

    const context = await repository.findByGrantId('grant-1')
    assert.equal(context.serviceId, 'service-1')
    assert.equal(context.relationshipId, 'relationship-1')
    assert.ok(context.createdAt instanceof Date)
  })

  it('leaves out a field that was not requested', async () => {
    const { repository } = createTestRepository()

    await repository.save('grant-1', { serviceId: 'service-1' })

    assert.equal(Object.hasOwn(await repository.findByGrantId('grant-1'), 'relationshipId'), false)
  })

  it('returns null for a grant with no saved context', async () => {
    const { repository } = createTestRepository()

    assert.equal(await repository.findByGrantId('missing-grant'), null)
  })

  it('lets Redis expire a context with its grant', async () => {
    const { repository, redis } = createTestRepository({ ttlSeconds: 1 })

    await repository.save('grant-1', { serviceId: 'service-1' })

    assert.ok(await redis.ttl('authContext:grant-1') > 0)
    await delay(1500)
    assert.equal(await repository.findByGrantId('grant-1'), null)
  })

  it('keeps a cached context no longer than its grant lives', async () => {
    const { repository, redis } = createTestRepository({ ttlSeconds: 1 })
    await repository.save('grant-1', { serviceId: 'service-1' })
    assert.equal((await repository.findByGrantId('grant-1')).serviceId, 'service-1')

    await redis.del('authContext:grant-1')

    assert.equal((await repository.findByGrantId('grant-1')).serviceId, 'service-1')
    await delay(1100)
    assert.equal(await repository.findByGrantId('grant-1'), null)
  })

  it('answers a repeated lookup from its cache until the cache is cleared', async () => {
    const { repository, redis } = createTestRepository()
    await repository.save('grant-1', { serviceId: 'service-1' })
    await repository.findByGrantId('grant-1')

    await redis.del('authContext:grant-1')

    assert.equal((await repository.findByGrantId('grant-1')).serviceId, 'service-1')
    repository.clearCache()
    assert.equal(await repository.findByGrantId('grant-1'), null)
  })

  it('returns a newly saved context in place of the cached one', async () => {
    const { repository } = createTestRepository()
    await repository.save('grant-1', { serviceId: 'old' })
    await repository.findByGrantId('grant-1')

    await repository.save('grant-1', { serviceId: 'new' })

    assert.equal((await repository.findByGrantId('grant-1')).serviceId, 'new')
  })

  it('keeps the cached context when saving fails', async () => {
    const cache = createCache({ maxEntries: 10 })
    const cachedContext = { serviceId: 'cached', createdAt: new Date() }
    cache.set('grant-1', cachedContext)
    const failingRedis = {
      async set () {
        throw new Error('write failed')
      }
    }
    const repository = createAuthContextRepository({ getRedisClient: () => failingRedis, cache, ttlSeconds: 60 })

    await assert.rejects(repository.save('grant-1', { serviceId: 'new' }), /write failed/)
    assert.equal(await repository.findByGrantId('grant-1'), cachedContext)
  })

  it('uses the configured cache capacity', async () => {
    const originalMaxEntries = config.authContextCache.maxEntries
    config.authContextCache.maxEntries = 1
    const redis = connectToRedis(redisServer)
    redisClients.push(redis)

    try {
      const repository = createAuthContextRepository({ getRedisClient: () => redis })
      await repository.save('grant-1', { serviceId: 'service-1' })
      await repository.save('grant-2', { serviceId: 'service-2' })
      await repository.findByGrantId('grant-1')
      await repository.findByGrantId('grant-2')

      await redis.del('authContext:grant-1', 'authContext:grant-2')

      assert.equal(await repository.findByGrantId('grant-1'), null)
    } finally {
      config.authContextCache.maxEntries = originalMaxEntries
    }
  })
})
