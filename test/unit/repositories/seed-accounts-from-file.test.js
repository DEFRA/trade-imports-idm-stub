import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadConfigWithSettings } from '../config/load-config.js'
import { loadAccountsFromFile, seedAccountsFromFile } from '../../../src/repositories/seed-accounts-from-file.js'
import { createAccountRepository } from '../../../src/repositories/account-repository.js'
import { newAccount } from '../../support/accounts.js'
import { withTempFile } from '../../support/temp-file.js'

function seedFileAccount (overrides = {}) {
  return newAccount({ firstName: 'Seeded', ...overrides })
}

describe('loadAccountsFromFile', () => {
  it('parses a JSON array of accounts', async () => {
    await withTempFile('[{"sub":"a"},{"sub":"b"}]', (filePath) => {
      assert.deepEqual(loadAccountsFromFile(filePath), [{ sub: 'a' }, { sub: 'b' }])
    })
  })

  function assertRefusedNamingFileAndReason (filePath, reason) {
    assert.throws(
      () => loadAccountsFromFile(filePath),
      (error) => {
        assert.ok(error.message.includes(`"${filePath}"`), `expected "${error.message}" to name the file "${filePath}"`)
        assert.match(error.message, reason)
        return true
      }
    )
  }

  it('throws naming the file when the file does not exist', () => {
    assertRefusedNamingFileAndReason('/nonexistent/seed.json', /Could not read/)
  })

  it('throws naming the file when the file is not valid JSON', async () => {
    await withTempFile('not json', (filePath) => {
      assertRefusedNamingFileAndReason(filePath, /is not valid JSON/)
    })
  })

  it('throws naming the file when the file does not contain a JSON array', async () => {
    await withTempFile('{"sub":"a"}', (filePath) => {
      assertRefusedNamingFileAndReason(filePath, /must contain a JSON array/)
    })
  })

  const itemsWithoutSub = [
    { description: 'an account with no sub', item: { email: 'no.sub@example.com' } },
    { description: 'an account with an empty sub', item: { sub: '' } },
    { description: 'an account with a numeric sub', item: { sub: 1 } },
    { description: 'a value that is not an object', item: 'a' }
  ]

  for (const { description, item } of itemsWithoutSub) {
    it(`refuses a file holding ${description}, naming the file and the item's index`, async () => {
      await withTempFile(JSON.stringify([{ sub: 'a' }, item]), (filePath) => {
        assert.throws(
          () => loadAccountsFromFile(filePath),
          (error) => {
            assert.equal(error.message, `Accounts file "${filePath}" holds an item at index 1 that is not an account with a sub`)
            return true
          }
        )
      })
    })
  }
})

describe('seedAccountsFromFile', () => {
  it('adds every account in the file to the repository', async () => {
    const repository = createAccountRepository()
    const accounts = [seedFileAccount(), seedFileAccount()]

    await withTempFile(JSON.stringify(accounts), async (filePath) => {
      const result = await seedAccountsFromFile(filePath, repository)

      assert.deepEqual(result, { total: 2 })
      assert.deepEqual((await repository.findAll()).map(({ sub }) => sub).sort(), accounts.map(({ sub }) => sub).sort())
    })
  })

  const duplicates = [
    { field: 'sub', secondOf: (first) => seedFileAccount({ sub: first.sub }) },
    { field: 'email', secondOf: (first) => seedFileAccount({ email: first.email.toUpperCase() }) },
    { field: 'contactId', secondOf: (first) => seedFileAccount({ contactId: first.contactId }) },
    { field: 'uniqueReference', secondOf: (first) => seedFileAccount({ uniqueReference: first.uniqueReference }) }
  ]

  for (const { field, secondOf } of duplicates) {
    it(`refuses a file holding two accounts with the same ${field}, naming the file, the ${field} and the second account's sub`, async () => {
      const first = seedFileAccount()
      const second = secondOf(first)

      await withTempFile(JSON.stringify([first, second]), async (filePath) => {
        await assert.rejects(
          seedAccountsFromFile(filePath, createAccountRepository()),
          (error) => {
            assert.equal(error.message, `Accounts file "${filePath}" holds another account with the ${field} of account ${second.sub}`)
            return true
          }
        )
      })
    })
  }

  async function repositorySeededFromDefaultFile () {
    const repository = createAccountRepository()
    const { seedFilePath } = await loadConfigWithSettings({})
    await seedAccountsFromFile(seedFilePath, repository)
    return repository
  }

  it('loads the default seed file, from which a login by Luke\'s email in any case finds him with Rebels, Jedi and Empire in that order', async () => {
    const repository = await repositorySeededFromDefaultFile()

    const luke = await repository.findByLoginIdentifier('LUKE.SKYWALKER@example.com')
    assert.equal(luke.sub, '0000000a-0000-4000-8000-000000000001')
    assert.deepEqual(luke.relationships.map(({ organisationName }) => organisationName), ['Rebels', 'Jedi', 'Empire'])
  })

  it('loads the default seed file holding exactly Luke and the five contract test users', async () => {
    const repository = await repositorySeededFromDefaultFile()

    assert.deepEqual((await repository.findAll()).map(({ sub }) => sub).sort(), [
      '0000000a-0000-4000-8000-000000000001',
      'c0a1b2c3-0001-4000-8000-000000000001',
      'c0a1b2c3-0002-4000-8000-000000000002',
      'c0a1b2c3-0003-4000-8000-000000000003',
      'c0a1b2c3-0004-4000-8000-000000000004',
      'c0a1b2c3-0005-4000-8000-000000000005'
    ])
  })
})
