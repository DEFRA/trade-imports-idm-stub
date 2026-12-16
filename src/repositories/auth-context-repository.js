/**
 * Auth context repository
 * Carries serviceId/relationshipId from the authorization request through to claims(),
 * since oidc-provider only re-exposes the grantId (not the original extraParams) at token
 * issuance time. Keyed by grantId, which is stable across a grant's access/refresh tokens.
 */

import { createCache } from '../cache/cache.js'
import config from '../config/index.js'
import { getRedisClient } from '../db/client.js'

function authContextKeyFor (grantId) {
  return `authContext:${grantId}`
}

/**
 * Create an auth context repository
 * @param {object} [options]
 * @param {Function} [options.getRedisClient]
 * @param {object} [options.cache]
 * @param {number} [options.ttlSeconds]
 * @returns {object}
 */
export function createAuthContextRepository ({
  getRedisClient: getRedis = getRedisClient,
  cache = createCache({ maxEntries: config.authContextCache.maxEntries }),
  ttlSeconds = config.oidc.ttl.refreshTokenSeconds
} = {}) {
  /**
   * Save the serviceId/relationshipId requested for a grant, expiring with the grant
   * @param {string} grantId
   * @param {object} context
   * @param {string} [context.serviceId]
   * @param {string} [context.relationshipId]
   * @returns {Promise<void>}
   */
  async function save (grantId, { serviceId, relationshipId } = {}) {
    const context = { serviceId, relationshipId, createdAt: new Date().toISOString() }
    await getRedis().set(authContextKeyFor(grantId), JSON.stringify(context), 'EX', ttlSeconds)
    cache.delete(grantId)
  }

  /**
   * Find context for a grant, caching it only until its grant lifetime expires
   * @param {string} grantId
   * @returns {Promise<object|null>}
   */
  async function findByGrantId (grantId) {
    const cachedContext = cache.get(grantId)
    if (cachedContext !== undefined) {
      return cachedContext
    }

    const value = await getRedis().get(authContextKeyFor(grantId))
    if (!value) {
      return null
    }

    const storedContext = JSON.parse(value)
    const context = { ...storedContext, createdAt: new Date(storedContext.createdAt) }
    const remainingTtlMs = context.createdAt.getTime() + (ttlSeconds * 1000) - Date.now()
    if (Number.isFinite(remainingTtlMs) && remainingTtlMs > 0) {
      cache.set(grantId, context, { ttlMs: remainingTtlMs })
    }
    return context
  }

  function clearCache () {
    cache.clear()
  }

  return {
    save,
    findByGrantId,
    clearCache
  }
}

const authContextRepository = createAuthContextRepository()

export const save = authContextRepository.save
export const findByGrantId = authContextRepository.findByGrantId
export const clearCache = authContextRepository.clearCache

export default {
  save,
  findByGrantId,
  clearCache
}
