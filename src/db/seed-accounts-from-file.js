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

  const indexWithoutSub = accounts.findIndex((account) => typeof account?.sub !== 'string' || account.sub === '')
  if (indexWithoutSub !== -1) {
    throw new Error(`Accounts file "${path}" holds an item at index ${indexWithoutSub} that is not an account with a sub`)
  }

  return accounts
}

async function addRefusingDuplicates (repository, account, path) {
  try {
    await repository.create(account)
  } catch (error) {
    if (error instanceof DuplicateAccountError) {
      throw new Error(`Accounts file "${path}" holds another account with the ${error.field} of account ${account.sub}`, { cause: error })
    }
    throw error
  }
}

/**
 * Adds every account in the file to the repository.
 * @param {string} path
 * @param {object} [repository] - The account repository to add the accounts to
 * @returns {Promise<{ total: number }>}
 * @throws {Error} When the file cannot be read, is not a JSON array, holds an item that is not an
 * account with a sub, or holds two accounts sharing a sub, email, contactId or uniqueReference. The
 * message names the file, for an item with no sub its index, and for a duplicate the field and the
 * account's sub.
 */
export async function seedAccountsFromFile (path, repository = accountRepository) {
  const accounts = loadAccountsFromFile(path)

  for (const account of accounts) {
    await addRefusingDuplicates(repository, account, path)
  }

  logger.info({ tenant: { message: `path ${path}, accountCount ${accounts.length}` } }, 'Seeded accounts from file')

  return { total: accounts.length }
}
