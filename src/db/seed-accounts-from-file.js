/**
 * Startup seed file loader - adds accounts from a JSON file without overwriting anything
 * already there (insert-only, keyed by sub).
 */

import { readFileSync } from 'node:fs'
import accountRepository from '../repositories/account-repository.js'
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
    throw new Error(`Could not read SEED_FILE_PATH "${path}": ${error.message}`, { cause: error })
  }

  let accounts
  try {
    accounts = JSON.parse(raw)
  } catch (error) {
    throw new Error(`SEED_FILE_PATH "${path}" is not valid JSON: ${error.message}`, { cause: error })
  }

  if (!Array.isArray(accounts)) {
    throw new Error(`SEED_FILE_PATH "${path}" must contain a JSON array of account documents`)
  }

  return accounts
}

/**
 * Adds any accounts from the file whose sub is not already taken. Existing accounts are left
 * untouched, so instances seeding the same file at once add each account once between them.
 * @param {string} path
 * @param {object} [repository] - Account repository, injectable for testing
 * @returns {Promise<{ inserted: number, total: number }>}
 */
export async function seedAccountsFromFile (path, repository = accountRepository) {
  const accounts = loadAccountsFromFile(path)

  let inserted = 0
  for (const account of accounts) {
    if (await repository.createIfMissing(account)) {
      inserted += 1
    }
  }

  logger.info(`Seed file ${path}: inserted ${inserted} of ${accounts.length} account(s) (${accounts.length - inserted} already existed)`)

  return { inserted, total: accounts.length }
}

export default { loadAccountsFromFile, seedAccountsFromFile }
