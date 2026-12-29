import { randomUUID } from 'node:crypto'
import { after, before } from 'node:test'
import { GenericContainer } from 'testcontainers'

import { buildRedisClient } from '../../src/db/index.js'
import { containerImage } from './containers/container-image.js'

export async function startRedis () {
  const redisPort = 6379
  const container = await new GenericContainer(containerImage('redis')).withExposedPorts(redisPort).start()
  return {
    host: container.getHost(),
    port: container.getMappedPort(redisPort),
    stop: async () => {
      await container.stop()
    }
  }
}

export function useTestRedis () {
  let redisServer
  const clients = []

  before(async () => {
    redisServer = await startRedis()
  })

  after(async () => {
    await Promise.all(clients.map((client) => client.quit()))
    await redisServer.stop()
  })

  return function connectToTestRedis (keyPrefix = `test-${randomUUID()}:`) {
    const client = buildRedisClient({
      host: redisServer.host,
      port: redisServer.port,
      keyPrefix,
      username: '',
      password: '',
      useSingleInstanceCache: true,
      useTLS: false
    })
    clients.push(client)
    return client
  }
}
