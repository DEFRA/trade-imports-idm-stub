import config from '../config/index.js'
import { builtRedisClient, describeRedisEndpoint, redisClient } from './client.js'
import logger from '../logging/logger.js'

/**
 * Connect to Redis and check it answers
 * @returns {Promise<void>}
 */
export async function connect () {
  const endpoint = describeRedisEndpoint(config.redis)
  try {
    await redisClient().ping()
    logger.info(`Redis answered at start-up on ${endpoint}`)
  } catch (error) {
    logger.error({ err: error }, `Redis did not answer at start-up on ${endpoint}`)
    throw error
  }
}

/**
 * Disconnect from Redis gracefully
 * @returns {Promise<void>}
 */
export async function disconnect () {
  try {
    const client = builtRedisClient()
    if (client) {
      await client.quit()
      logger.info('Disconnected from Redis')
    }
  } catch (error) {
    logger.error({ err: error }, 'Error disconnecting from Redis')
  }
}
