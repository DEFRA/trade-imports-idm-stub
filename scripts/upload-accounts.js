#!/usr/bin/env node
/**
 * Pushes data/accounts.development.json (or a given file) into whichever Redis the app's own
 * REDIS_* settings/.env point at. Unlike the startup SEED_FILE_PATH mechanism, this always
 * overwrites existing accounts (matched by sub) with the file's current contents, so it's
 * meant for iterating on local seed data - not for production seeding.
 *
 * Usage:
 *   node scripts/upload-accounts.js [path/to/accounts.json] [--wipe]
 *
 *   --wipe   Delete every existing account first, for a completely fresh load
 */

import 'dotenv/config'
import { loadAccountsFromFile } from '../src/db/seed-accounts-from-file.js'
import { disconnect } from '../src/db/index.js'
import accountRepository from '../src/repositories/account-repository.js'

const args = process.argv.slice(2)
const wipe = args.includes('--wipe')
const path = args.find((arg) => !arg.startsWith('--')) ?? 'data/accounts.development.json'

const accounts = loadAccountsFromFile(path)

if (wipe) {
  const existingAccounts = await accountRepository.findAll()
  for (const { sub } of existingAccounts) {
    await accountRepository.deleteBySub(sub)
  }
  console.log(`Wiped ${existingAccounts.length} existing account(s)`)
}

let inserted = 0

for (const account of accounts) {
  if (!await accountRepository.findBySub(account.sub)) {
    inserted += 1
  }
  await accountRepository.replaceBySub(account.sub, account)
}

console.log(`${path}: inserted ${inserted}, replaced ${accounts.length - inserted} (${accounts.length} total)`)

await disconnect()
