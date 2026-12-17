import { readFileSync } from 'node:fs'
import accountRepository, { DuplicateAccountError } from '../repositories/account-repository.js'
import logger from '../logging/logger.js'

/**
 * @param {string} path
 * @returns {object[]} Parsed account documents
 */
export function loadAccountsFromFile (path) {
  let raw
  try {
    raw = readFileSync(path, 'utf-8')
  } catch (error) {
    throw new Error(`Could not read accounts file "${path}": ${error.message}`, { cause: error })
  }

  let accounts
  try {
    accounts = JSON.parse(raw)
  } catch (error) {
    throw new Error(`Accounts file "${path}" is not valid JSON: ${error.message}`, { cause: error })
  }

  if (!Array.isArray(accounts)) {
    throw new Error(`Accounts file "${path}" must contain a JSON array of account documents`)
  }

  return accounts
}

async function addUnlessClashing (repository, account) {
  try {
    return await repository.createIfMissing(account) ? 'inserted' : 'existing'
  } catch (error) {
    if (!(error instanceof DuplicateAccountError)) {
      throw error
    }
    logger.warn({ err: error }, `Seed skipped account ${account.sub}: another account holds its ${error.field}`)
    return 'skipped'
  }
}

/**
 * Adds any accounts from the file whose sub is not already taken, and leaves existing accounts
 * untouched. An account whose email, contactId or uniqueReference another account holds is
 * skipped, and the rest are still added.
 * @param {string} path
 * @param {object} [repository] - The account repository to add the accounts to
 * @returns {Promise<{ inserted: number, skipped: number, total: number }>}
 */
export async function seedAccountsFromFile (path, repository = accountRepository) {
  const accounts = loadAccountsFromFile(path)

  const counts = { inserted: 0, existing: 0, skipped: 0 }
  for (const account of accounts) {
    counts[await addUnlessClashing(repository, account)] += 1
  }

  logger.info(`Seeded accounts from file path ${path} inserted ${counts.inserted} existing ${counts.existing} skipped ${counts.skipped} total ${accounts.length}`)

  return { inserted: counts.inserted, skipped: counts.skipped, total: accounts.length }
}
