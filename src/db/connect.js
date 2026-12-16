/**
 * Redis connection lifecycle management
 */

import { getClient, getRedisClient } from './client.js'
import logger from '../logging/logger.js'

/**
 * Connect to Redis and check it answers
 * @returns {Promise<void>}
 */
export async function connect () {
  try {
    await getRedisClient().ping()
    logger.info('Connected to Redis successfully')
  } catch (error) {
    logger.error({ err: error }, 'Failed to connect to Redis')
    throw error
  }
}

/**
 * Disconnect from Redis gracefully
 * @returns {Promise<void>}
 */
export async function disconnect () {
  try {
    const client = getClient()
    if (client) {
      await client.quit()
      logger.info('Disconnected from Redis')
    }
  } catch (error) {
    logger.error({ err: error }, 'Error disconnecting from Redis')
  }
}

export default {
  connect,
  disconnect
}
