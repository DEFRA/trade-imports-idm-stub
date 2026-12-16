import { getRedisClient } from '../db/index.js'

const grantable = new Set([
  'AccessToken',
  'AuthorizationCode',
  'RefreshToken',
  'DeviceCode',
  'BackchannelAuthenticationRequest'
])

const consumable = new Set([
  'AuthorizationCode',
  'RefreshToken',
  'DeviceCode',
  'BackchannelAuthenticationRequest'
])

const grantKeyFor = (grantId) => `grant:${grantId}`
const userCodeKeyFor = (userCode) => `userCode:${userCode}`
const uidKeyFor = (uid) => `uid:${uid}`

/**
 * oidc-provider adapter that keeps each model instance in Redis, expiring with it. Every
 * command names one key, so it works against a Redis cluster as well as a single instance.
 */
class RedisAdapter {
  /**
   * @param {string} name - The oidc-provider model name
   * @param {import('ioredis').Redis|import('ioredis').Cluster} [redis]
   */
  constructor (name, redis = getRedisClient()) {
    this.name = name
    this.redis = redis
  }

  /**
   * Upsert a model instance, expiring it after expiresIn seconds when given
   * @param {string} id
   * @param {object} payload
   * @param {number} [expiresIn]
   */
  async upsert (id, payload, expiresIn) {
    const key = this.key(id)
    const value = JSON.stringify(payload)

    if (consumable.has(this.name)) {
      const transaction = this.redis.multi().hset(key, 'payload', value)
      if (expiresIn) {
        transaction.expire(key, Math.ceil(expiresIn))
      }
      await transaction.exec()
    } else if (expiresIn) {
      await this.redis.set(key, value, 'EX', Math.ceil(expiresIn))
    } else {
      await this.redis.set(key, value)
    }

    if (grantable.has(this.name) && payload.grantId) {
      await this.addToGrant(payload.grantId, key, expiresIn)
    }
    if (payload.userCode) {
      await this.setLookup(userCodeKeyFor(payload.userCode), id, expiresIn)
    }
    if (payload.uid) {
      await this.setLookup(uidKeyFor(payload.uid), id, expiresIn)
    }
  }

  /**
   * Find a model instance by ID
   * @param {string} id
   * @returns {Promise<object|undefined>}
   */
  async find (id) {
    const key = this.key(id)

    if (consumable.has(this.name)) {
      const { payload, consumed } = await this.redis.hgetall(key)
      if (!payload) return undefined
      return consumed === undefined
        ? JSON.parse(payload)
        : { ...JSON.parse(payload), consumed: Number(consumed) }
    }

    const value = await this.redis.get(key)
    return value ? JSON.parse(value) : undefined
  }

  /**
   * Find a model instance by user code
   * @param {string} userCode
   * @returns {Promise<object|undefined>}
   */
  async findByUserCode (userCode) {
    const id = await this.redis.get(userCodeKeyFor(userCode))
    return id ? this.find(id) : undefined
  }

  /**
   * Find a model instance by UID
   * @param {string} uid
   * @returns {Promise<object|undefined>}
   */
  async findByUid (uid) {
    const id = await this.redis.get(uidKeyFor(uid))
    return id ? this.find(id) : undefined
  }

  /**
   * Destroy a model instance by ID
   * @param {string} id
   */
  async destroy (id) {
    await this.redis.del(this.key(id))
  }

  /**
   * Destroy every model instance recorded against a grant
   * @param {string} grantId
   */
  async revokeByGrantId (grantId) {
    const grantKey = grantKeyFor(grantId)
    const keys = await this.redis.lrange(grantKey, 0, -1)
    await Promise.all(keys.map((key) => this.redis.del(key)))
    await this.redis.del(grantKey)
  }

  /**
   * Mark a model instance as consumed, keeping its expiry. Does nothing once it has expired
   * @param {string} id
   */
  async consume (id) {
    const markConsumedWhileKeyExists = `
      if redis.call('EXISTS', KEYS[1]) == 1 then
        return redis.call('HSET', KEYS[1], 'consumed', ARGV[1])
      end
      return 0`
    await this.redis.eval(markConsumedWhileKeyExists, 1, this.key(id), Math.floor(Date.now() / 1000))
  }

  key (id) {
    return `${this.name}:${id}`
  }

  async addToGrant (grantId, key, expiresIn) {
    const grantKey = grantKeyFor(grantId)
    await this.redis.rpush(grantKey, key)
    if (expiresIn && Math.ceil(expiresIn) > await this.redis.ttl(grantKey)) {
      await this.redis.expire(grantKey, Math.ceil(expiresIn))
    }
  }

  async setLookup (lookupKey, id, expiresIn) {
    if (expiresIn) {
      await this.redis.set(lookupKey, id, 'EX', Math.ceil(expiresIn))
    } else {
      await this.redis.set(lookupKey, id)
    }
  }
}

export { RedisAdapter }
