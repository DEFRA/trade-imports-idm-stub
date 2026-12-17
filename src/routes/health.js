import { getRedisClient } from '../db/index.js'
import logger from '../logging/logger.js'

export const platformHealthRoute = {
  method: 'GET',
  path: '/health',
  handler: (request, h) => {
    return h.response({ message: 'success' }).code(200)
  }
}

export const livenessRoute = {
  method: 'GET',
  path: '/health/live',
  handler: (request, h) => {
    return h.response({ status: 'alive' }).code(200)
  }
}

export const readinessRoute = {
  method: 'GET',
  path: '/health/ready',
  handler: async (request, h) => {
    try {
      await getRedisClient().ping()
      return h.response({ status: 'ready', database: 'connected' }).code(200)
    } catch (error) {
      logger.warn({ err: error }, 'Readiness check failed: Redis did not answer')
      return h.response({ status: 'not_ready', database: 'disconnected' }).code(503)
    }
  }
}

export default [platformHealthRoute, livenessRoute, readinessRoute]
