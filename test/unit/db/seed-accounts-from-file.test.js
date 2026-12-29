import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { loadAccountsFromFile, seedAccountsFromFile } from '../../../src/db/seed-accounts-from-file.js'
import { createTestAccountRepository, newAccount } from '../../test-helpers/accounts.js'
import { useTestRedis } from '../../test-helpers/redis.js'

const connect = useTestRedis()

async function withTempFile (content, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'seed-accounts-'))
  const filePath = path.join(dir, 'seed.json')
  writeFileSync(filePath, content)
  try {
    return await fn(filePath)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function createInstanceRepository (keyPrefix) {
  return createTestAccountRepository(connect(keyPrefix))
}

function seedFileAccount (overrides = {}) {
  return newAccount({ firstName: 'Seeded', ...overrides })
}

describe('loadAccountsFromFile', () => {
  it('parses a JSON array of accounts', async () => {
    await withTempFile('[{"sub":"a"},{"sub":"b"}]', (filePath) => {
      assert.deepEqual(loadAccountsFromFile(filePath), [{ sub: 'a' }, { sub: 'b' }])
    })
  })

  it('throws when the file does not exist', () => {
    assert.throws(() => loadAccountsFromFile('/nonexistent/seed.json'), /Could not read accounts file "\/nonexistent\/seed.json"/)
  })

  it('throws when the file is not valid JSON', async () => {
    await withTempFile('not json', (filePath) => {
      assert.throws(() => loadAccountsFromFile(filePath), /is not valid JSON/)
    })
  })

  it('throws when the file does not contain a JSON array', async () => {
    await withTempFile('{"sub":"a"}', (filePath) => {
      assert.throws(() => loadAccountsFromFile(filePath), /must contain a JSON array/)
    })
  })
})

describe('seedAccountsFromFile', () => {
  it('adds accounts that do not already exist', async () => {
    const repository = createInstanceRepository()
    const accounts = [seedFileAccount(), seedFileAccount()]

    await withTempFile(JSON.stringify(accounts), async (filePath) => {
      const result = await seedAccountsFromFile(filePath, repository)

      assert.deepEqual(result, { inserted: 2, skipped: 0, total: 2 })
      assert.deepEqual((await repository.findAll()).map(({ sub }) => sub).sort(), accounts.map(({ sub }) => sub).sort())
    })
  })

  it('leaves an existing account untouched, only adding new ones', async () => {
    const repository = createInstanceRepository()
    const existing = await repository.create(seedFileAccount({ firstName: 'Changed through the Admin API' }))
    const added = seedFileAccount()

    await withTempFile(JSON.stringify([{ ...existing, firstName: 'Seeded' }, added]), async (filePath) => {
      const result = await seedAccountsFromFile(filePath, repository)

      assert.deepEqual(result, { inserted: 1, skipped: 0, total: 2 })
      assert.deepEqual(await repository.findBySub(existing.sub), existing)
      assert.equal((await repository.findBySub(added.sub)).firstName, 'Seeded')
    })
  })

  it('skips an account whose email another account holds, and still adds the accounts after it', async () => {
    const repository = createInstanceRepository()
    const holder = await repository.create(seedFileAccount())
    const clashing = seedFileAccount({ email: holder.email })
    const nextAccount = seedFileAccount()

    await withTempFile(JSON.stringify([clashing, nextAccount]), async (filePath) => {
      const result = await seedAccountsFromFile(filePath, repository)

      assert.deepEqual(result, { inserted: 1, skipped: 1, total: 2 })
      assert.equal(await repository.findBySub(clashing.sub), null)
      assert.equal((await repository.findBySub(nextAccount.sub)).sub, nextAccount.sub)
    })
  })

  it('adds each account once when two instances seed the same file at the same time', async () => {
    const keyPrefix = `test-${randomUUID()}:`
    const firstInstance = createInstanceRepository(keyPrefix)
    const secondInstance = createInstanceRepository(keyPrefix)
    const accounts = [seedFileAccount(), seedFileAccount(), seedFileAccount()]

    await withTempFile(JSON.stringify(accounts), async (filePath) => {
      const [firstResult, secondResult] = await Promise.all([
        seedAccountsFromFile(filePath, firstInstance),
        seedAccountsFromFile(filePath, secondInstance)
      ])

      assert.equal(firstResult.inserted + secondResult.inserted, accounts.length)
      assert.equal((await firstInstance.findAll()).length, accounts.length)
    })
  })
})
