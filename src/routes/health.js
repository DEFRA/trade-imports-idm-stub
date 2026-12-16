/**
 * Health check routes
 * Liveness and readiness probes for container orchestration
 */

import { getRedisClient } from '../db/index.js'

/**
 * Platform health check - answers while the process is running
 */
export const platformHealthRoute = {
  method: 'GET',
  path: '/health',
  handler: (request, h) => {
    return h.response({ message: 'success' }).code(200)
  }
}

/**
 * Liveness probe - checks if process is running
 * Used by container orchestration to verify the process is alive
 */
export const livenessRoute = {
  method: 'GET',
  path: '/health/live',
  handler: (request, h) => {
    return h.response({ status: 'alive' }).code(200)
  }
}

/**
 * Readiness probe - checks if service is ready to receive traffic
 * Verifies:
 * - Redis connectivity
 */
export const readinessRoute = {
  method: 'GET',
  path: '/health/ready',
  handler: async (request, h) => {
    try {
      await getRedisClient().ping()
      return h.response({ status: 'ready', database: 'connected' }).code(200)
    } catch (error) {
      request.logger.warn({ err: error }, 'Readiness check failed: Redis did not answer')
      return h.response({
        status: 'not_ready',
        database: 'disconnected',
        error: error.message
      }).code(503)
    }
  }
}

export default [platformHealthRoute, livenessRoute, readinessRoute]
