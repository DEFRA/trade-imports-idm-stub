import { Cluster, Redis } from 'ioredis'
import config from '../config/index.js'
import logger from '../logging/logger.js'

let appRedisClient = null

export function describeRedisEndpoint ({ host, port, useSingleInstanceCache, useTLS }) {
  const mode = useSingleInstanceCache ? 'single instance' : 'cluster'
  return `${mode} ${host}:${port}${useTLS ? ' over TLS' : ''}`
}

/**
 * Build a Redis client from the redis section of the app config: a single instance when
 * useSingleInstanceCache is true, else a cluster. A username adds credentials, and useTLS adds
 * TLS, to either kind.
 * @param {object} redisConfig - The redis section of the app config
 * @returns {Redis|Cluster}
 */
export function buildRedisClient (redisConfig) {
  const { host, port, keyPrefix } = redisConfig
  const credentials = redisConfig.username === ''
    ? {}
    : { username: redisConfig.username, password: redisConfig.password }
  const tls = redisConfig.useTLS ? { tls: {} } : {}
  const connectionOptions = { enableReadyCheck: false, ...credentials, ...tls }

  const client = redisConfig.useSingleInstanceCache
    ? new Redis({ host, port, keyPrefix, ...connectionOptions })
    : new Cluster([{ host, port }], {
      keyPrefix,
      slotsRefreshTimeout: 10000,
      dnsLookup: (address, callback) => callback(null, address),
      redisOptions: connectionOptions
    })

  const endpoint = describeRedisEndpoint(redisConfig)
  client.on('connect', () => {
    logger.info(`Connected to Redis ${endpoint}`)
  })
  client.on('error', (error) => {
    logger.error({ err: error }, `Redis connection error on ${endpoint}`)
  })

  return client
}

/**
 * The app's Redis client, built from the app config on the first call
 * @returns {Redis|Cluster}
 */
export function redisClient () {
  appRedisClient ??= buildRedisClient(config.redis)
  return appRedisClient
}

export function builtRedisClient () {
  return appRedisClient
}
