#!/usr/bin/env node

import 'dotenv/config'
import { loadAccountsFromFile } from '../src/db/seed-accounts-from-file.js'
import { disconnect } from '../src/db/index.js'
import accountRepository from '../src/repositories/account-repository.js'

const args = process.argv.slice(2)
const wipe = args.includes('--wipe')
const path = args.find((arg) => !arg.startsWith('--')) ?? 'data/accounts.development.json'

async function wipeAccounts () {
  const existingAccounts = await accountRepository.findAll()
  for (const { sub } of existingAccounts) {
    await accountRepository.deleteBySub(sub)
  }
  console.log(`Wiped ${existingAccounts.length} existing account(s)`)
}

async function uploadAccounts (accounts) {
  const counts = { inserted: 0, replaced: 0 }
  for (const account of accounts) {
    const exists = await accountRepository.findBySub(account.sub)
    try {
      await accountRepository.replaceBySub(account.sub, account)
    } catch (error) {
      throw new Error(`Could not upload account ${account.sub} after inserting ${counts.inserted} and replacing ${counts.replaced}`, { cause: error })
    }
    counts[exists ? 'replaced' : 'inserted'] += 1
  }
  console.log(`${path}: inserted ${counts.inserted}, replaced ${counts.replaced} (${accounts.length} total)`)
}

try {
  const accounts = loadAccountsFromFile(path)
  if (wipe) {
    await wipeAccounts()
  }
  await uploadAccounts(accounts)
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await disconnect()
}
