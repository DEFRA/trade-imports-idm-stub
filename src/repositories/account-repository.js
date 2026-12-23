import { randomBytes } from 'node:crypto'

const lowerCase = (value) => value.toLowerCase()
const unchanged = (value) => value

const matchedFields = [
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

function comparableValueOf (account, field) {
  const value = account?.[field]
  if (value === undefined || value === null) {
    return undefined
  }
  const { normalize } = matchedFields.find((matched) => matched.field === field)
  return normalize(String(value))
}

function newAccountId () {
  return randomBytes(12).toString('hex')
}

/**
 * Create an account repository that holds its accounts in this process's memory
 * @returns {object}
 */
export function createAccountRepository () {
  const accountsBySub = new Map()

  function accountsMatching (field, value) {
    const wanted = comparableValueOf({ [field]: value }, field)
    return [...accountsBySub.values()].filter((account) => comparableValueOf(account, field) === wanted)
  }

  function refuseUniqueFieldsTaken (account) {
    for (const { field } of matchedFields.filter(({ unique }) => unique)) {
      if (comparableValueOf(account, field) === undefined) {
        continue
      }
      if (accountsMatching(field, account[field]).length > 0) {
        throw new DuplicateAccountError(field)
      }
    }
  }

  /**
   * Create a new account
   * @param {object} account - Account data
   * @returns {Promise<object>} Created account with _id
   * @throws {DuplicateAccountError} When the sub, email, contactId or uniqueReference is taken
   */
  async function create (account) {
    if (accountsBySub.has(account.sub)) {
      throw new DuplicateAccountError('sub')
    }
    refuseUniqueFieldsTaken(account)
    const now = new Date().toISOString()
    const created = { ...account, _id: newAccountId(), createdAt: now, updatedAt: now }
    accountsBySub.set(created.sub, created)
    return created
  }

  /**
   * Find all accounts, oldest first
   * @returns {Promise<array>} Array of accounts
   */
  async function findAll () {
    return [...accountsBySub.values()]
      .sort((first, second) => first.createdAt.localeCompare(second.createdAt) || first.sub.localeCompare(second.sub))
  }

  /**
   * Find an account by its token subject identifier
   * @param {string} sub - Account sub claim
   * @returns {Promise<object|null>} Account or null if not found
   */
  async function findBySub (sub) {
    return accountsBySub.get(sub) ?? null
  }

  /**
   * Find an account by email address, ignoring case
   * @param {string} email
   * @returns {Promise<object|null>}
   */
  async function findByEmail (email) {
    return accountsMatching('email', email)[0] ?? null
  }

  /**
   * Find an account by the identifier entered at login (email or CRN, ignoring case).
   * Several accounts may share a CRN; the one with the lowest sub is found.
   * @param {string} identifier - Submitted email address or CRN
   * @returns {Promise<object|null>} Account or null if not found
   */
  async function findByLoginIdentifier (identifier) {
    if (typeof identifier !== 'string') {
      return null
    }

    const [lowestSubHoldingCrn] = accountsMatching('crn', identifier)
      .sort((first, second) => first.sub.localeCompare(second.sub))
    return await findByEmail(identifier) ?? lowestSubHoldingCrn ?? null
  }

  return {
    create,
    findAll,
    findBySub,
    findByEmail,
    findByLoginIdentifier
  }
}

const accountRepository = createAccountRepository()

export const create = accountRepository.create
export const findAll = accountRepository.findAll
export const findBySub = accountRepository.findBySub
export const findByEmail = accountRepository.findByEmail
export const findByLoginIdentifier = accountRepository.findByLoginIdentifier

export default accountRepository
