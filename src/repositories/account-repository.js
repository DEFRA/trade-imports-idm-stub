import { randomBytes } from 'node:crypto'
import { createCache } from '../cache/cache.js'
import config from '../config/index.js'
import { getRedisClient } from '../db/client.js'

const ACCOUNT_SUBS_KEY = 'accounts'

const lowerCase = (value) => value.toLowerCase()
const unchanged = (value) => value

const indexedFields = [
  { field: 'email', unique: true, normalize: lowerCase },
  { field: 'contactId', unique: true, normalize: unchanged },
  { field: 'uniqueReference', unique: true, normalize: unchanged },
  { field: 'crn', unique: false, normalize: lowerCase }
]

export class DuplicateAccountError extends Error {
  constructor (field) {
    super(`An account with this ${field} already exists`)
    this.name = 'DuplicateAccountError'
    this.field = field
  }
}

function storedAccountKeyFor (sub) {
  return `account:${sub}`
}

function indexKeyFor (field, value) {
  const { normalize, unique } = indexedFields.find((indexed) => indexed.field === field)
  const normalizedValue = normalize(String(value))
  return unique ? `account-${field}:${normalizedValue}` : `accounts-with-${field}:${normalizedValue}`
}

function indexEntriesOf (account) {
  return indexedFields
    .filter(({ field }) => account?.[field] !== undefined && account?.[field] !== null)
    .map(({ field, unique }) => ({ field, unique, key: indexKeyFor(field, account[field]) }))
}

function newAccountId () {
  return randomBytes(12).toString('hex')
}

/**
 * Create an account repository
 * @param {object} [options]
 * @param {Function} [options.getRedisClient] - Returns the Redis client the accounts live in
 * @param {object} [options.cache] - The cache that holds accounts read from Redis
 * @returns {object}
 */
export function createAccountRepository ({
  getRedisClient: getRedis = getRedisClient,
  cache = createCache({ maxEntries: config.accountCache.maxEntries })
} = {}) {
  function cachedAccountKeyFor (id) {
    return `account:${id}`
  }

  function lookupCacheKey (type, value) {
    return `lookup:${type}:${value}`
  }

  function cacheAccount (account, lookupKey) {
    if (typeof account?._id !== 'string') {
      return
    }

    const id = account._id
    const options = { ttlMs: config.accountCache.ttlMs }
    cache.set(cachedAccountKeyFor(id), account, options)

    if (typeof account.sub === 'string') {
      cache.set(lookupCacheKey('sub', account.sub), id, options)
    }
    if (typeof account.email === 'string') {
      cache.set(lookupCacheKey('email', account.email), id, options)
    }
    if (lookupKey) {
      cache.set(lookupKey, id, options)
    }
  }

  function invalidateAccount (id) {
    if (typeof id === 'string') {
      cache.delete(cachedAccountKeyFor(id))
    }
  }

  function invalidateAccountLookups (account) {
    if (typeof account?.sub === 'string') {
      cache.delete(lookupCacheKey('sub', account.sub))
    }
    if (typeof account?.email === 'string') {
      cache.delete(lookupCacheKey('email', account.email))
      cache.delete(lookupCacheKey('login', account.email))
    }
    if (typeof account?.crn === 'string') {
      cache.delete(lookupCacheKey('login', account.crn))
    }
  }

  function invalidateCachedAccount (account) {
    invalidateAccount(account?._id)
    invalidateAccountLookups(account)
  }

  async function findCachedAccountByLookup (key, find) {
    const cachedId = cache.get(key)
    if (cachedId !== undefined) {
      const cachedAccount = cache.get(cachedAccountKeyFor(cachedId))
      if (cachedAccount !== undefined) {
        return cachedAccount
      }

      cache.delete(key)
    }

    const account = await find()
    if (account) {
      cacheAccount(account, key)
    }
    return account
  }

  async function readAccount (sub) {
    const value = await getRedis().get(storedAccountKeyFor(sub))
    return value ? JSON.parse(value) : null
  }

  async function readAccountByUniqueIndex (field, value) {
    const sub = await getRedis().get(indexKeyFor(field, value))
    return sub ? readAccount(sub) : null
  }

  async function readFirstAccountBySharedIndex (field, value) {
    const subs = await getRedis().smembers(indexKeyFor(field, value))
    for (const sub of subs.sort()) {
      const account = await readAccount(sub)
      if (account) {
        return account
      }
    }
    return null
  }

  async function releaseIndexKeys (sub, entries) {
    const redis = getRedis()
    for (const { key, unique } of entries) {
      if (!unique) {
        await redis.srem(key, sub)
      } else if (await redis.get(key) === sub) {
        await redis.del(key)
      }
    }
  }

  async function claimUniqueIndexKeys (sub, entries) {
    const redis = getRedis()
    const claimedEntries = []
    for (const entry of entries.filter(({ unique }) => unique)) {
      if (await redis.set(entry.key, sub, 'NX') === 'OK') {
        claimedEntries.push(entry)
      } else if (await redis.get(entry.key) !== sub) {
        await releaseIndexKeys(sub, claimedEntries)
        throw new DuplicateAccountError(entry.field)
      }
    }
  }

  async function addToSharedIndexes (sub, entries) {
    const redis = getRedis()
    for (const { key } of entries.filter(({ unique }) => !unique)) {
      await redis.sadd(key, sub)
    }
  }

  async function writeAccount (existingAccount, account) {
    const redis = getRedis()
    const entries = indexEntriesOf(account)
    await claimUniqueIndexKeys(account.sub, entries)
    await redis.set(storedAccountKeyFor(account.sub), JSON.stringify(account))
    await addToSharedIndexes(account.sub, entries)
    await redis.sadd(ACCOUNT_SUBS_KEY, account.sub)

    const keptKeys = new Set(entries.map(({ key }) => key))
    const staleEntries = indexEntriesOf(existingAccount).filter(({ key }) => !keptKeys.has(key))
    await releaseIndexKeys(account.sub, staleEntries)
  }

  async function insertAccount (account) {
    const redis = getRedis()
    const now = new Date().toISOString()
    const document = { ...account, _id: newAccountId(), createdAt: now, updatedAt: now }
    const accountKey = storedAccountKeyFor(document.sub)

    if (await redis.set(accountKey, JSON.stringify(document), 'NX') !== 'OK') {
      return null
    }

    const entries = indexEntriesOf(document)
    try {
      await claimUniqueIndexKeys(document.sub, entries)
    } catch (error) {
      await redis.del(accountKey)
      throw error
    }
    await addToSharedIndexes(document.sub, entries)
    await redis.sadd(ACCOUNT_SUBS_KEY, document.sub)
    invalidateAccountLookups(document)
    return document
  }

  /**
   * Create a new account
   * @param {object} account - Account data
   * @returns {Promise<object>} Created account with _id
   * @throws {DuplicateAccountError} When the sub, email, contactId or uniqueReference is taken
   */
  async function create (account) {
    const created = await insertAccount(account)
    if (!created) {
      throw new DuplicateAccountError('sub')
    }
    return created
  }

  /**
   * Create an account unless one with its sub already exists
   * @param {object} account - Account data
   * @returns {Promise<object|null>} Created account, or null when the sub was already taken
   * @throws {DuplicateAccountError} When the email, contactId or uniqueReference is taken
   */
  async function createIfMissing (account) {
    return insertAccount(account)
  }

  /**
   * Find all accounts, oldest first
   * @returns {Promise<array>} Array of accounts
   */
  async function findAll () {
    const subs = await getRedis().smembers(ACCOUNT_SUBS_KEY)
    const accounts = await Promise.all(subs.map(readAccount))
    return accounts
      .filter(Boolean)
      .sort((first, second) => first.createdAt.localeCompare(second.createdAt) || first.sub.localeCompare(second.sub))
  }

  /**
   * Find an account by its token subject identifier
   * @param {string} sub - Account sub claim
   * @returns {Promise<object|null>} Account or null if not found
   */
  async function findBySub (sub) {
    return findCachedAccountByLookup(lookupCacheKey('sub', sub), () => readAccount(sub))
  }

  /**
   * Find an account by email address, ignoring case
   * @param {string} email
   * @returns {Promise<object|null>}
   */
  async function findByEmail (email) {
    return findCachedAccountByLookup(lookupCacheKey('email', email), () => readAccountByUniqueIndex('email', email))
  }

  /**
   * Replace or create an account identified by its subject
   * @param {string} sub
   * @param {object} account
   * @returns {Promise<object>}
   * @throws {DuplicateAccountError} When the email, contactId or uniqueReference belongs to another account
   */
  async function replaceBySub (sub, account) {
    const existingAccount = await readAccount(sub)
    const now = new Date().toISOString()
    const replacement = {
      ...account,
      sub,
      _id: existingAccount?._id ?? newAccountId(),
      createdAt: existingAccount?.createdAt ?? now,
      updatedAt: now
    }

    await writeAccount(existingAccount, replacement)
    invalidateCachedAccount(existingAccount)
    invalidateCachedAccount(replacement)
    return replacement
  }

  /**
   * Apply a shallow update to an account identified by its subject
   * @param {string} sub
   * @param {object} fields
   * @returns {Promise<object|null>}
   * @throws {DuplicateAccountError} When the email, contactId or uniqueReference belongs to another account
   */
  async function patchBySub (sub, fields) {
    const existingAccount = await readAccount(sub)
    if (!existingAccount) {
      return null
    }

    const updatedAccount = { ...existingAccount, ...fields, sub, updatedAt: new Date().toISOString() }
    await writeAccount(existingAccount, updatedAccount)
    invalidateCachedAccount(existingAccount)
    invalidateCachedAccount(updatedAccount)
    return updatedAccount
  }

  /**
   * Delete an account by its subject
   * @param {string} sub
   * @returns {Promise<object|null>} Deleted account or null
   */
  async function deleteBySub (sub) {
    const redis = getRedis()
    const deletedAccount = await readAccount(sub)
    if (!deletedAccount) {
      return null
    }

    await redis.del(storedAccountKeyFor(sub))
    await redis.srem(ACCOUNT_SUBS_KEY, sub)
    await releaseIndexKeys(sub, indexEntriesOf(deletedAccount))
    invalidateCachedAccount(deletedAccount)
    return deletedAccount
  }

  /**
   * Find an account by the identifier entered at login (email or CRN, ignoring case)
   * @param {string} identifier - Submitted email address or CRN
   * @returns {Promise<object|null>} Account or null if not found
   */
  async function findByLoginIdentifier (identifier) {
    if (typeof identifier !== 'string') {
      return null
    }

    return findCachedAccountByLookup(lookupCacheKey('login', identifier), async () =>
      await readAccountByUniqueIndex('email', identifier) ?? await readFirstAccountBySharedIndex('crn', identifier)
    )
  }

  function clearCache () {
    cache.clear()
  }

  return {
    create,
    createIfMissing,
    findAll,
    findBySub,
    findByEmail,
    findByLoginIdentifier,
    replaceBySub,
    patchBySub,
    deleteBySub,
    clearCache
  }
}

const accountRepository = createAccountRepository()

export const create = accountRepository.create
export const createIfMissing = accountRepository.createIfMissing
export const findAll = accountRepository.findAll
export const findBySub = accountRepository.findBySub
export const findByEmail = accountRepository.findByEmail
export const findByLoginIdentifier = accountRepository.findByLoginIdentifier
export const replaceBySub = accountRepository.replaceBySub
export const patchBySub = accountRepository.patchBySub
export const deleteBySub = accountRepository.deleteBySub
export const clearCache = accountRepository.clearCache

export default accountRepository
