import { randomUUID } from 'node:crypto'
import { GenericContainer } from 'testcontainers'

import { buildRedisClient } from '../../src/db/client.js'

const redisImage = 'redis:7.2.3-alpine3.18'
const redisPort = 6379

/**
 * Start a throwaway Redis container
 * @returns {Promise<{ host: string, port: number, stop: () => Promise<void> }>}
 */
export async function startRedis () {
  const container = await new GenericContainer(redisImage).withExposedPorts(redisPort).start()
  return {
    host: container.getHost(),
    port: container.getMappedPort(redisPort),
    stop: async () => {
      await container.stop()
    }
  }
}

/**
 * Connect to a started Redis the way the app does, under a key prefix of its own
 * @param {{ host: string, port: number }} redis
 * @param {string} [keyPrefix]
 * @returns {import('ioredis').Redis}
 */
export function connectToRedis ({ host, port }, keyPrefix = `test-${randomUUID()}:`) {
  return buildRedisClient({
    host,
    port,
    keyPrefix,
    username: '',
    password: '',
    useSingleInstanceCache: true,
    useTLS: false
  })
}
