import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Cluster, Redis } from 'ioredis'

import { buildRedisClient } from '../../../src/db/index.js'

const unreachableRedis = { host: '127.0.0.1', port: 1, keyPrefix: 'client-test:' }

function disconnectedClientBuiltFrom (redisConfig) {
  const client = buildRedisClient(redisConfig)
  client.disconnect()
  return client
}

describe('buildRedisClient', () => {
  it('builds a cluster client whose connections carry the credentials and TLS', () => {
    const client = disconnectedClientBuiltFrom({
      ...unreachableRedis,
      username: 'redis-user',
      password: 'redis-password',
      useSingleInstanceCache: false,
      useTLS: true
    })

    assert.ok(client instanceof Cluster)
    assert.equal(client.options.keyPrefix, 'client-test:')
    assert.equal(client.options.redisOptions.username, 'redis-user')
    assert.equal(client.options.redisOptions.password, 'redis-password')
    assert.deepEqual(client.options.redisOptions.tls, {})
  })

  it('builds a single-instance client that carries TLS when asked', () => {
    const client = disconnectedClientBuiltFrom({
      ...unreachableRedis,
      username: '',
      password: '',
      useSingleInstanceCache: true,
      useTLS: true
    })

    assert.ok(client instanceof Redis)
    assert.deepEqual(client.options.tls, {})
  })
})
