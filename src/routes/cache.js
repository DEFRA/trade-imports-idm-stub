/**
 * Cache management routes
 */

import logger from '../logging/logger.js'
import { clearCache as clearAuthContextCache } from '../repositories/auth-context-repository.js'
import { adminRoute } from './admin.js'

export default [
  adminRoute('DELETE', '/cache/auth-context', (request, h) => {
    clearAuthContextCache()
    logger.info('Cleared the auth context cache on this instance')
    return h.response().code(204)
  })
]
