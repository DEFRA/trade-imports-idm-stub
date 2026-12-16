/**
 * Redis client singleton
 * Provides a single persistent connection to Redis for the app lifetime
 */

import { Cluster, Redis } from 'ioredis'
import config from '../config/index.js'
import logger from '../logging/logger.js'

const db = 0

let redisClient = null

/**
 * Build a Redis client: a single instance locally, a cluster with credentials and TLS in CDP
 * @param {object} redisConfig - The redis section of the app config
 * @returns {Redis|Cluster}
 */
export function buildRedisClient (redisConfig) {
  const { host, port, keyPrefix } = redisConfig
  const credentials = redisConfig.username === ''
    ? {}
    : { username: redisConfig.username, password: redisConfig.password }
  const tls = redisConfig.useTLS ? { tls: {} } : {}

  const client = redisConfig.useSingleInstanceCache
    ? new Redis({ port, host, db, keyPrefix, enableReadyCheck: false, ...credentials, ...tls })
    : new Cluster([{ host, port }], {
      keyPrefix,
      slotsRefreshTimeout: 10000,
      dnsLookup: (address, callback) => callback(null, address),
      redisOptions: { db, enableReadyCheck: false, ...credentials, ...tls }
    })

  client.on('connect', () => {
    logger.info('Connected to Redis server')
  })

  client.on('error', (error) => {
    logger.error({ err: error }, 'Redis connection error')
  })

  return client
}

/**
 * Get or create the app's Redis client
 * @returns {Redis|Cluster}
 */
export function getRedisClient () {
  redisClient ??= buildRedisClient(config.redis)
  return redisClient
}

/**
 * Get the Redis client if one has been created
 * @returns {Redis|Cluster|null}
 */
export function getClient () {
  return redisClient
}

export default {
  getRedisClient,
  getClient
}
