import { readFileSync } from 'node:fs'
import accountRepository, { DuplicateAccountError } from './account-repository.js'
import logger from '../logging/logger.js'

/**
 * @param {string} seedFilePath
 * @returns {object[]} Parsed account documents
 */
export function loadAccountsFromFile (seedFilePath) {
  let raw
  try {
    raw = readFileSync(seedFilePath, 'utf-8')
  } catch (error) {
    throw new Error(`Could not read seed file "${seedFilePath}": ${error.message}`, { cause: error })
  }

  let accounts
  try {
    accounts = JSON.parse(raw)
  } catch (error) {
    throw new Error(`Seed file "${seedFilePath}" is not valid JSON: ${error.message}`, { cause: error })
  }

  if (!Array.isArray(accounts)) {
    throw new Error(`Seed file "${seedFilePath}" must contain a JSON array of account documents`)
  }

  const indexWithoutSub = accounts.findIndex((account) => typeof account?.sub !== 'string' || account.sub === '')
  if (indexWithoutSub !== -1) {
    throw new Error(`Seed file "${seedFilePath}" holds an item at index ${indexWithoutSub} that is not an account with a sub`)
  }

  return accounts
}

async function addRefusingDuplicates (repository, account, seedFilePath) {
  try {
    await repository.create(account)
  } catch (error) {
    if (error instanceof DuplicateAccountError) {
      throw new Error(`Seed file "${seedFilePath}" holds another account with the ${error.field} of account ${account.sub}`, { cause: error })
    }
    throw error
  }
}

/**
 * Adds every account in the file to the repository.
 * @param {string} seedFilePath
 * @param {object} [repository] - The account repository to add the accounts to
 * @returns {Promise<{ total: number }>}
 * @throws {Error} When the file cannot be read, is not a JSON array, holds an item that is not an
 * account with a sub, or holds two accounts sharing a sub, email, contactId or uniqueReference. The
 * message names the file, for an item with no sub its index, and for a duplicate the field and the
 * account's sub.
 */
export async function seedAccountsFromFile (seedFilePath, repository = accountRepository) {
  const accounts = loadAccountsFromFile(seedFilePath)

  for (const account of accounts) {
    await addRefusingDuplicates(repository, account, seedFilePath)
  }

  logger.info({ tenant: { message: `seedFilePath ${seedFilePath}, accountCount ${accounts.length}` } }, 'Seeded accounts from the seed file')

  return { total: accounts.length }
}
